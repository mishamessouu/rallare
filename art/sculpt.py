"""More ways to shape clay than the simple shapes in `clay.py`: lumps, turned
shapes, tubes, chiselled rock, and soft shade painted into the colours."""
import math

import bmesh
import bpy
from mathutils import Vector

import clay
from clay import Model, rgb


def _checked(add):
    """Two repairs for scripts that import this file. `Model` stores linear numbers where Blender expects
    sRGB, so its colours come out darker than the hex you give. And Blender sometimes guesses wrong which
    side of a closed shape is out; the Board does not draw a face seen from behind."""
    def wrapped(self, bm, colour, *rest, **named):
        mesh = add(self, bm, colour, *rest, **named)
        check = bmesh.new()
        check.from_mesh(mesh)
        if all(edge.is_manifold for edge in check.edges) and check.calc_volume(signed=True) < 0:
            mesh.flip_normals()
        check.free()
        value = rgb('#ffffff' if colour == 'tint' else colour)
        for corner in mesh.color_attributes['Color'].data:
            corner.color = value
        return mesh
    return wrapped


Model._add = _checked(Model._add)


def blob(m, balls, colour, faces=300, voxel=0.03, smooth=8, cut=None, at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), loose=False):
    """Balls pressed together into one lump of clay. Each ball is (position, radii) or (position, radii, rotation).
    `cut` slices the lump flat at that height. With `loose` the light model keeps the balls apart, as simple
    as they can be: many small lumps with shade between them read better than one lump with too few corners."""
    if clay.LIGHT and loose:
        for ball in balls:
            radii = ball[1] if isinstance(ball[1], tuple) else (ball[1],) * 3
            m.ball(ball[0], tuple(r * 1.1 for r in radii), colour, detail=1, rot=ball[2] if len(ball) > 2 else (8, 13, 0))
        return None
    faces = faces * 0.24 if clay.LIGHT else faces
    bm = bmesh.new()
    for ball in balls:
        radii = ball[1] if isinstance(ball[1], tuple) else (ball[1],) * 3
        turn = ball[2] if len(ball) > 2 else (0, 0, 0)
        part = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
        bmesh.ops.transform(bm, matrix=m.place(ball[0], turn, radii), verts=part['verts'])
    mesh = bpy.data.meshes.new('lump')
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new('lump', mesh)
    bpy.context.collection.objects.link(ob)
    remesh = ob.modifiers.new('one lump', 'REMESH')
    remesh.mode, remesh.voxel_size = 'VOXEL', voxel
    soft = ob.modifiers.new('thumbs', 'SMOOTH')
    soft.factor, soft.iterations = 0.5, smooth
    fewer = ob.modifiers.new('fewer', 'DECIMATE')
    count = len(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    fewer.ratio = min(1, faces / max(1, count * 2))
    bpy.context.view_layer.update()
    out = bmesh.new()
    out.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
    bpy.data.objects.remove(ob)
    if cut is not None:
        geom = out.verts[:] + out.edges[:] + out.faces[:]
        bmesh.ops.bisect_plane(out, geom=geom, plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_inner=True)
    return m.lump(m.mesh(out, colour, at=at, rot=rot, scale=scale))


def lathe(m, profile, colour, sides=24, at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """A shape turned on a wheel. `profile` is (radius, height) from the bottom to the top."""
    sides = clay.around(sides, max(r for r, _ in profile))
    bm = bmesh.new()
    rings = []
    for radius, z in profile:
        if radius < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((radius * math.cos(a), radius * math.sin(a), z))
                          for a in (i * math.tau / sides for i in range(sides))])
    for low, high in zip(rings, rings[1:]):
        for i in range(sides):
            k = (i + 1) % sides
            ring = [low[i % len(low)], low[k % len(low)], high[k % len(high)], high[i % len(high)]]
            face = list(dict.fromkeys(ring))
            if len(face) > 2:
                bm.faces.new(face)
    return m.mesh(bm, colour, at=at, rot=rot, scale=scale)


def tube(m, path, radius, colour, sides=8, closed=False, flat=1.0, at=(0, 0, 0), rot=(0, 0, 0)):
    """A round bar along `path`. `radius` is a number or one for each point. `flat` squeezes it in height."""
    points = [Vector(p) for p in path]
    count = len(points)
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * count
    sides = min(sides, 3 if max(radii) < 0.05 else 4 if max(radii) < 0.09 else 6) if clay.LIGHT else sides
    bm = bmesh.new()
    rings = []
    side = None
    for i, p in enumerate(points):
        before = points[i - 1] if closed or i else p
        after = points[(i + 1) % count] if closed or i < count - 1 else p
        along = (after - before).normalized()
        # Carry the frame along from ring to ring, so that the bar never twists.
        side = side - along * side.dot(along) if side else along.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 0.05 else along.cross(Vector((0, 1, 0))).normalized()
        up = side.cross(along)
        rings.append([bm.verts.new(p + radii[i] * (math.cos(a) * side + math.sin(a) * flat * up))
                      for a in (k * math.tau / sides for k in range(sides))])
    for i in range(count if closed else count - 1):
        low, high = rings[i], rings[(i + 1) % count]
        for k in range(sides):
            n = (k + 1) % sides
            bm.faces.new((low[k], low[n], high[n], high[k]))
    if not closed:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    return m.mesh(bm, colour, at=at, rot=rot)


def arc(centre, radius, start, stop, steps, plane='xy'):
    """Points along a part of a circle, angles in degrees."""
    out = []
    for i in range(steps):
        a = math.radians(start + (stop - start) * i / (steps - 1))
        u, v = radius * math.cos(a), radius * math.sin(a)
        x, y, z = centre
        out.append((x + u, y + v, z) if plane == 'xy' else (x + u, y, z + v))
    return out


def facets(mesh):
    """Keep every face flat, also when the corner between two faces is shallow. Last step for a shape:
    loose faces have no inside, so nothing can work out later which way they should look."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.split_edges(bm, edges=bm.edges[:])
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def stack(m, rings, colour, bevel=0.0, flat=True, cap=True, at=(0, 0, 0), rot=(0, 0, 0)):
    """Rings of points with equal length, joined from the bottom to the top. A ring of one point is a tip.
    `colour` is a hex colour, or function(middle of the face, ring number) -> hex colour."""
    bm = bmesh.new()
    made = [[bm.verts.new(p) for p in ring] for ring in rings]
    level = {}
    for j, (low, high) in enumerate(zip(made, made[1:])):
        for i in range(len(low)):
            k = (i + 1) % len(low)
            if len(high) == 1:
                level[bm.faces.new((low[i], low[k], high[0]))] = j
            else:
                level[bm.faces.new((low[i], low[k], high[k], high[i]))] = j
    if cap and len(made[-1]) > 2:
        level[bm.faces.new(made[-1])] = len(made) - 1
    inks = None
    if callable(colour):
        inks = {f.calc_center_median().freeze(): colour(f.calc_center_median(), j) for f, j in level.items()}
    mesh = m.mesh(bm, '#ffffff' if inks else colour, bevel=bevel)
    if inks:
        layer = mesh.color_attributes['Color']
        for poly in mesh.polygons:
            near = min(inks, key=lambda p: (p - poly.center).length_squared)
            for loop in poly.loop_indices:
                layer.data[loop].color = rgb(inks[near])
    mesh.transform(m.place(at, rot))
    return facets(mesh) if flat and bevel == 0 else mesh


def paint(mesh, change):
    """`change(position, normal, colour) -> colour` for every corner of a shape already added. Colours are linear."""
    layer = mesh.color_attributes['Color']
    normals = mesh.corner_normals
    for poly in mesh.polygons:
        for loop in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop].vertex_index].co
            old = tuple(layer.data[loop].color)
            new = change(co, normals[loop].vector, old)
            layer.data[loop].color = (*[min(1, max(0, c)) for c in new[:3]], 1)
    return mesh


def blend(mesh, low, high, z0, z1):
    """Colours that run from `low` at height z0 to `high` at height z1."""
    a, b = rgb(low), rgb(high)

    def change(co, _normal, _old):
        t = min(1, max(0, (co.z - z0) / (z1 - z0)))
        return tuple(p + (q - p) * t for p, q in zip(a, b))
    return paint(mesh, change)


def settle(m, height, dark=0.62, under=0.8):
    """Soft shade near the ground and below overhangs, so a small model still looks round.
    The light model has real corner shade baked in, and needs only a little of this."""
    if clay.LIGHT:
        dark, under = (1 + dark) / 2, 1
    for meshes in m.parts.values():
        for mesh in meshes:
            def change(co, normal, old):
                t = min(1, max(0, co.z / height))
                k = (dark + (1 - dark) * t ** 0.7) * (under + (1 - under) * min(1, normal.z + 1))
                return tuple(c * k for c in old)
            paint(mesh, change)
