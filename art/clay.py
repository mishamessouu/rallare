"""Shared helpers for the Claytable models. Every script in art/ uses them.

Run a script with Blender (no window):
    blender -b --factory-startup -P art/trains.py -- [--preview DIR] [--light] [name ...]

A model is built from simple shapes. `Model` collects them in two groups:
  clay  keeps the colours you give it (vertex colours)
  tint  is white, and the Board colours it for each copy (the Player colour, the Route colour)
Axes while modelling: +X is forward (east), +Y is north, +Z is up, the ground is z = 0.
Every model is made twice. The detailed one goes to art/out/, for pictures (the Photo, the cards). The light one goes
to art/out/light/: fewer sides, no bevels, no hidden triangles, and soft corner shade in its colours (light.py).
`node art/pack.mjs` makes the small files the Board loads from the light ones.
The GLB comes out as three.js wants it: +X east, +Y up, +Z south.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'art', 'out')

LIGHT = False
"""True while the light models are made. Read it as `clay.LIGHT`."""


def around(sides, radius):
    """How many sides a round shape needs. On the Board a small one is only a few pixels wide."""
    if not LIGHT:
        return sides
    return min(sides, next((n for limit, n in ((0.09, 6), (0.2, 8), (0.4, 12), (0.7, 14)) if radius < limit), 16))


def rgb(hex_colour):
    """'#b84637' as linear RGBA, which is what vertex colours store."""
    h = hex_colour.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb) + (1.0,)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


class Model:
    """One GLB file. Add shapes, then `save()`."""

    def __init__(self, name):
        reset()
        self.name = name
        self.parts = {'clay': [], 'tint': []}

    def _add(self, bm, colour, bevel, smooth, matrix, segments=2):
        """`colour` is a hex colour, or 'tint'."""
        if LIGHT:
            bevel = 0
        if bevel > 0:
            edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(35)]
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segments, profile=0.6, affect='EDGES', clamp_overlap=True)
        bm.transform(matrix)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        group = 'tint' if colour == 'tint' else 'clay'
        layer = bm.loops.layers.color.new('Color')
        value = rgb('#ffffff' if colour == 'tint' else colour)
        for face in bm.faces:
            face.smooth = smooth
            for loop in face.loops:
                loop[layer] = value
        mesh = bpy.data.meshes.new(self.name)
        bm.to_mesh(mesh)
        bm.free()
        self.parts[group].append(mesh)
        return mesh

    @staticmethod
    def place(at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        """A matrix from a position, a rotation in degrees (x, y, z) and a scale."""
        r = [math.radians(a) for a in rot]
        turn = Matrix.Rotation(r[2], 4, 'Z') @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[0], 4, 'X')
        return Matrix.Translation(Vector(at)) @ turn @ Matrix.Diagonal((*scale, 1))

    def box(self, at, size, colour, bevel=0.02, rot=(0, 0, 0), segments=2):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bm.transform(Matrix.Diagonal((*size, 1)))
        return self._add(bm, colour, bevel, True, self.place(at, rot), segments)

    def cyl(self, at, radius, height, colour, top=None, sides=14, bevel=0.012, rot=(0, 0, 0)):
        """An upright cylinder, or a cone when `top` (the upper radius) differs. Turn it with `rot`."""
        bm = bmesh.new()
        sides = around(sides, max(radius, top or 0))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=radius, radius2=radius if top is None else top, depth=height)
        return self._add(bm, colour, bevel, True, self.place(at, rot), 1)

    @staticmethod
    def lump(mesh):
        """Says that this shape is round all over: the light model then never shows its corners."""
        mesh.attributes.new('lump', 'BOOLEAN', 'FACE').data.foreach_set('value', [True] * len(mesh.polygons))
        return mesh

    def ball(self, at, radii, colour, detail=2, rot=(0, 0, 0)):
        bm = bmesh.new()
        big = max(radii) if isinstance(radii, tuple) else radii
        if LIGHT and big < 0.07:
            bmesh.ops.create_uvsphere(bm, u_segments=4, v_segments=2, radius=1)
        else:
            bmesh.ops.create_icosphere(bm, subdivisions=1 if LIGHT and big < 0.4 else detail, radius=1)
        return self.lump(self._add(bm, colour, 0, True, self.place(at, rot, radii if isinstance(radii, tuple) else (radii,) * 3)))

    def prism(self, points, depth, colour, at=(0, 0, 0), rot=(0, 0, 0), bevel=0.012):
        """A flat outline in the X-Z plane, pushed `depth` along Y and centred. Good for roofs, signs and arches."""
        bm = bmesh.new()
        front = [bm.verts.new((x, -depth / 2, z)) for x, z in points]
        face = bm.faces.new(front)
        back = bmesh.ops.extrude_face_region(bm, geom=[face])
        bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[v for v in back['geom'] if isinstance(v, bmesh.types.BMVert)])
        return self._add(bm, colour, bevel, True, self.place(at, rot), 1)

    def lathe(self, profile, colour, at=(0, 0, 0), rot=(0, 0, 0), sides=16):
        """A turned shape: `profile` is [(radius, z), ...] from the bottom up. Good for domes, bells and balloons."""
        bm = bmesh.new()
        sides = around(sides, max(r for r, _ in profile))
        rings = []
        for r, z in profile:
            if r <= 0.0001:
                rings.append([bm.verts.new((0, 0, z))])
            else:
                rings.append([bm.verts.new((r * math.cos(math.tau * i / sides), r * math.sin(math.tau * i / sides), z)) for i in range(sides)])
        for low, high in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                corners = [low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]
                bm.faces.new(list(dict.fromkeys(corners)))
        for ring in (rings[0], rings[-1]):
            if len(ring) > 1:
                bm.faces.new(ring)
        return self._add(bm, colour, 0, True, self.place(at, rot))

    def tube(self, points, radius, colour, sides=6, closed=False):
        """A round bar through `points`. `radius` is one number, or one for each point."""
        bm = bmesh.new()
        path = [Vector(p) for p in points]
        n = len(path)
        radii = radius if isinstance(radius, (list, tuple)) else [radius] * n
        sides = min(sides, 3 if max(radii) < 0.03 else 4 if max(radii) < 0.06 else 6) if LIGHT else sides
        span = [max(p[i] for p in path) - min(p[i] for p in path) for i in range(3)]
        across = Vector([1.0 if i == span.index(min(span)) else 0.0 for i in range(3)])
        rings = []
        for i, p in enumerate(path):
            before = path[(i - 1) % n] if closed or i > 0 else p
            after = path[(i + 1) % n] if closed or i < n - 1 else p
            along = (after - before).normalized()
            side = along.cross(across).normalized()
            up = side.cross(along)
            rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a)) * radii[i])
                          for a in (math.tau * (k + 0.5) / sides for k in range(sides))])
        for i in range(n if closed else n - 1):
            low, high = rings[i], rings[(i + 1) % n]
            for k in range(sides):
                bm.faces.new((low[k], low[(k + 1) % sides], high[(k + 1) % sides], high[k]))
        if not closed:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
        return self._add(bm, colour, 0, True, Matrix.Identity(4))

    @staticmethod
    def paint(mesh, colour_at):
        """Colour a shape face by face: `colour_at(centre)` gives a hex colour, or None to keep the old one."""
        layer = mesh.color_attributes['Color']
        for poly in mesh.polygons:
            colour = colour_at(poly.center)
            if colour:
                for i in poly.loop_indices:
                    layer.data[i].color = rgb(colour)

    def mesh(self, bm, colour, bevel=0.0, smooth=True, at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        """Any bmesh you built yourself."""
        return self._add(bm, colour, bevel, smooth, self.place(at, rot, scale))

    def _join(self):
        objects = []
        for group, meshes in self.parts.items():
            if not meshes:
                continue
            obs = []
            for mesh in meshes:
                ob = bpy.data.objects.new(group, mesh)
                bpy.context.collection.objects.link(ob)
                obs.append(ob)
            bpy.ops.object.select_all(action='DESELECT')
            for ob in obs:
                ob.select_set(True)
            bpy.context.view_layer.objects.active = obs[0]
            if len(obs) > 1:
                bpy.ops.object.join()
            ob = bpy.context.view_layer.objects.active
            ob.name = ob.data.name = group
            mat = bpy.data.materials.new(group)
            mat.use_nodes = True
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            shader = nodes.get('Principled BSDF')
            shader.inputs['Roughness'].default_value = 0.62
            colour = nodes.new('ShaderNodeVertexColor')
            colour.layer_name = 'Color'
            links.new(colour.outputs['Color'], shader.inputs['Base Color'])
            # Without an active colour the exporter puts a white COLOR_0 first, and three.js reads only that one.
            ob.data.color_attributes.active_color_index = ob.data.color_attributes.render_color_index = 0
            ob.data.materials.clear()
            ob.data.materials.append(mat)
            for poly in ob.data.polygons:
                poly.material_index = 0
            # Keep hard corners hard and round ones smooth.
            bpy.ops.object.select_all(action='DESELECT')
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(42))
            objects.append(ob)
        self.parts = {'clay': [], 'tint': []}
        return objects

    def save(self, folder=None):
        """Write <folder>/<name>.glb and print its size. Returns the objects, so you can render them."""
        folder = folder or (os.path.join(OUT, 'light') if LIGHT else OUT)
        os.makedirs(folder, exist_ok=True)
        objects = self._join()
        if LIGHT:
            from light import lighten
            lighten(objects, self.name)
        path = os.path.join(folder, self.name + '.glb')
        bpy.ops.export_scene.gltf(
            filepath=path, export_format='GLB', export_yup=True, export_apply=True,
            export_texcoords=False, export_normals=True, export_materials='EXPORT',
            export_vertex_color='ACTIVE', export_animations=False, export_skins=False, export_morph=False)
        triangles = sum(len(p.vertices) - 2 for ob in objects for p in ob.data.polygons)
        print(f'MODEL {self.name}: {triangles} triangles, {os.path.getsize(path) / 1024:.1f} kB')
        return objects


def render(path, tint='#0f9d9a', size=(640, 480), view=(1.0, -1.5, 1.0), background='#e9dcc3', samples=48, zoom=1.15, transparent=False):
    """Render what is in the scene to `path`, framed from the direction `view`. Uses Cycles on the GPU."""
    scene = bpy.context.scene
    meshes = [o for o in scene.objects if o.type == 'MESH']
    for ob in meshes:
        if ob.name.startswith('tint') and ob.data.materials:
            shader = ob.data.materials[0].node_tree.nodes['Principled BSDF']
            for link in list(shader.inputs['Base Color'].links):
                ob.data.materials[0].node_tree.links.remove(link)
            shader.inputs['Base Color'].default_value = rgb(tint)
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    low = Vector([min(c[i] for c in corners) for i in range(3)])
    high = Vector([max(c[i] for c in corners) for i in range(3)])
    centre, reach = (low + high) / 2, (high - low).length

    if not transparent:
        bpy.ops.mesh.primitive_plane_add(size=reach * 30, location=(centre.x, centre.y, low.z))
        ground = bpy.data.materials.new('ground')
        ground.use_nodes = True
        ground.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = rgb(background)
        bpy.context.object.data.materials.append(ground)

    def light(offset, energy, width, colour):
        data = bpy.data.lights.new('light', 'AREA')
        data.energy, data.size, data.color = energy * reach * reach, width * reach, colour
        ob = bpy.data.objects.new('light', data)
        ob.location = centre + Vector(offset) * reach
        ob.rotation_euler = (centre - ob.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(ob)
    light((-1.6, -1.2, 2.2), 90, 0.9, (1.0, 0.90, 0.74))
    light((1.8, 0.6, 1.2), 22, 1.8, (0.74, 0.86, 1.0))

    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = rgb('#dfe8ea')
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    scene.world = world

    camera = bpy.data.cameras.new('camera')
    camera.type = 'ORTHO'
    ob = bpy.data.objects.new('camera', camera)
    ob.location = centre + Vector(view).normalized() * reach * 4
    ob.rotation_euler = (centre - ob.location).to_track_quat('-Z', 'Y').to_euler()
    camera.ortho_scale = reach * zoom
    camera.clip_end = reach * 20
    scene.collection.objects.link(ob)
    scene.camera = ob

    scene.render.engine = 'CYCLES'
    cycles = bpy.context.preferences.addons['cycles'].preferences
    try:
        cycles.compute_device_type = 'OPTIX'
        cycles.get_devices()
        for device in cycles.devices:
            device.use = device.type == 'OPTIX'
        scene.cycles.device = 'GPU'
    except TypeError:
        pass
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'Standard'
    scene.render.film_transparent = transparent
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = 'WEBP' if path.endswith('.webp') else 'PNG'
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    scene.render.image_settings.quality = 86
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main(builders):
    """`builders` is {name: function(Model)}. Builds all of them, or the ones named after `--`: first the detailed
    model, then the light one. With --light only the light one."""
    global LIGHT
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    preview = None
    if '--preview' in args:
        at = args.index('--preview')
        preview = args[at + 1]
        del args[at:at + 2]
    kinds = [True] if '--light' in args else [False, True]
    for name in [a for a in args if a != '--light'] or builders:
        for LIGHT in kinds:
            model = Model(name)
            builders[name](model)
            model.save()
            if preview:
                os.makedirs(preview, exist_ok=True)
                render(os.path.join(preview, name + ('-light' if LIGHT else '') + '.png'))
