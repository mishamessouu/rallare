"""Bakes the Board: everything that stands still is lit once, here, and the game only shows the pictures.

    node apps/client/bake/export.mjs                                       # what stands where, to art/out/board/
    blender -b --factory-startup -P art/board.py -- [--samples N] [step ...]

Steps: photo, table, ground, tabletop, glb, trains, extras. Without names: all of them.
They write apps/client/public/board/ and their part of apps/client/src/board/baked.json.
It needs art/out/*.glb (see README.md).

Board coordinates are x east, y up, z south. Blender has x east, y north, z up: `spot` turns one into the other.
"""
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clay import OUT, ROOT, rgb  # noqa: E402

WORK = os.path.join(OUT, 'board')
PUBLIC = os.path.join(ROOT, 'apps', 'client', 'public', 'board')
BAKED = os.path.join(ROOT, 'apps', 'client', 'src', 'board', 'baked.json')

# The pictures from straight above: [west, north, width, depth] in Board units, and pixels for one unit.
GROUND = ([-33.28, -19.6, 66.56, 41.6], 2048 / 66.56)
TABLETOP = ([-80, -58.8, 160, 120], 8)

SUN = {'from': (-34, 33, 15), 'colour': '#ffdca6', 'strength': 4.9, 'soft': 3.0}
SKY = {'colour': '#cfe4ff', 'strength': 0.56}


def spot(x, y, z):
    return (x, -z, y)


# ---------------------------------------------------------------- pictures

def look(img):
    """How light becomes a picture: nothing changes below 0.76, and brighter light bends softly towards white.
    Colours stay as clear as the clay is."""
    rgb_, start = np.maximum(img[..., :3], 0), 0.76
    peak = rgb_.max(axis=-1, keepdims=True)
    room = 1 - start
    low = np.where(peak > start, 1 - room * room / np.maximum(peak + room - start, 1e-6), peak)
    out = rgb_ * low / np.maximum(peak, 1e-6)
    pale = 1 - 1 / (0.15 * (peak - low) + 1)
    return np.concatenate([out + (low - out) * pale, img[..., 3:]], axis=-1)


def encode(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def save(name, img, quality, steps=15):
    """`img` is linear light, top row first, with 3 or 4 channels. Writes a WebP."""
    h, w, channels = img.shape
    full = np.ones((h, w, 4), np.float32)
    full[..., :3] = encode(img[..., :3])
    if channels == 4:
        # A few steps are enough for a soft edge, and they pack much smaller.
        full[..., 3] = np.round(np.clip(img[..., 3], 0, 1) * steps) / steps
    out = bpy.data.images.new(name, w, h, alpha=channels == 4)
    out.pixels.foreach_set(full[::-1].ravel())
    out.file_format = 'WEBP'
    path = os.path.join(PUBLIC, name)
    out.save(filepath=path, quality=quality)
    bpy.data.images.remove(out)
    print(f'PICTURE {name}: {w}x{h}, {os.path.getsize(path) / 1000:.0f} kB')


def render(width, height):
    """What the camera sees, in linear light with alpha, top row first."""
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = os.path.join(WORK, 'render.exr')
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(scene.render.filepath)
    data = np.empty(width * height * 4, np.float32)
    img.pixels.foreach_get(data)
    bpy.data.images.remove(img)
    data = data.reshape(height, width, 4)[::-1].copy()
    if scene.render.film_transparent:
        data[..., :3] /= np.maximum(data[..., 3:], 1e-4)
    return data


def smaller(img, up, down):
    """Exactly `up / down` times the size, by area."""
    big = img.repeat(up, axis=0).repeat(up, axis=1)
    h, w = big.shape[0] // down, big.shape[1] // down
    return big[:h * down, :w * down].reshape(h, down, w, down, -1).mean(axis=(1, 3))


def blurred(img, sigmas):
    """The picture out of focus, once for each of `sigmas`, in pixels."""
    h, w = img.shape[:2]
    edge = int(max(sigmas) * 3) + 2
    padded = np.pad(img, ((edge, edge), (edge, edge), (0, 0)), mode='edge')
    size = padded.shape[:2]
    waves = np.fft.rfft2(padded, axes=(0, 1))
    far = np.fft.fftfreq(size[0])[:, None] ** 2 + np.fft.rfftfreq(size[1]) ** 2
    out = []
    for sigma in sigmas:
        soft = np.fft.irfft2(waves * np.exp(-2 * (math.pi * sigma) ** 2 * far)[..., None], size, axes=(0, 1))
        out.append(np.maximum(soft[edge:edge + h, edge:edge + w], 0).astype(np.float32))
    return out


def smoothstep(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def lens(img, scene, scale):
    """The toy look: the Table round the board goes out of focus and darker. `scale` is Photo pixels for one pixel.
    Both pictures of the Table use the same distances, so they fit together."""
    photo = scene['photo']
    h, w = img.shape[:2]
    px = (np.arange(w) + 0.5 - w / 2) * scale
    py = ((np.arange(h) + 0.5 - h / 2) * scale)[:, None]
    # The board on the Photo has four straight sides. How far outside the nearest one is a pixel?
    west, north, east, south = scene['tray']
    y = scene['heights']['sea']
    corners = [on_photo(photo, *c) for c in ((west, y, north), (east, y, north), (east, y, south), (west, y, south))]
    outside = np.zeros((h, w), np.float32)
    for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1]):
        length = math.hypot(bx - ax, by - ay)
        outside = np.maximum(outside, ((by - ay) * (px - ax) - (bx - ax) * (py - ay)) / length)
    sharpness = [0, 2, 5, 10, 18, 30]
    want = np.interp(np.maximum(outside - 30, 0), [0, 250, 900, 2500], [0, 7, 16, 30])
    layers = [img] + blurred(img, [s / scale for s in sharpness[1:]])
    out = layers[0]
    for i in range(1, len(sharpness)):
        t = np.clip((want - sharpness[i - 1]) / (sharpness[i] - sharpness[i - 1]), 0, 1)[..., None]
        out = out + (layers[i] - out) * t
    return out * (1 - 0.72 * smoothstep(60, 2600, outside))[..., None]


def on_photo(photo, x, y, z):
    """The same as `onPhoto` in photo-camera.ts, from the centre of the picture."""
    dx, dy, dz = x - photo['target']['x'], y - photo['target']['y'], z - photo['target']['z']
    sin, cos = math.sin(photo['tilt']), math.cos(photo['tilt'])
    scale = photo['focal'] / (photo['distance'] - dy * cos - dz * sin)
    return dx * scale, (dz * cos - dy * sin) * scale


# ---------------------------------------------------------------- materials

class Nodes:
    """A short way to write shader nodes."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.shader = self.tree.nodes['Principled BSDF']

    def add(self, kind, out=0, settings=None, **inputs):
        node = self.tree.nodes.new('ShaderNode' + kind)
        for key, value in (settings or {}).items():
            setattr(node, key, value)
        for key, value in inputs.items():
            self.plug(node, int(key[1:]) if key[0] == '_' and key[1:].isdigit() else key.replace('_', ' '), value)
        return node.outputs[out]

    def plug(self, node, key, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, node.inputs[key])
        else:
            node.inputs[key].default_value = value

    def math(self, operation, *values):
        return self.add('Math', settings={'operation': operation}, **{f'_{i}': v for i, v in enumerate(values)})

    def mix(self, factor, a, b, blend='MIX'):
        return self.add('MixRGB', settings={'blend_type': blend}, Fac=factor, Color1=a, Color2=b)

    def place(self):
        return self.add('NewGeometry')

    def stretched(self, scale, offset=None):
        return self.add('Mapping', Vector=self.place(), Scale=scale, **({'Location': offset} if offset is not None else {}))

    def noise(self, scale, detail=3.0, vector=None, rough=0.55):
        return self.add('TexNoise', Vector=vector if vector is not None else self.place(), Scale=scale, Detail=detail, Roughness=rough)

    def ramp(self, value, stops):
        node = self.tree.nodes.new('ShaderNodeValToRGB')
        self.tree.links.new(value, node.inputs[0])
        while len(node.color_ramp.elements) < len(stops):
            node.color_ramp.elements.new(0.5)
        for element, (at, colour) in zip(node.color_ramp.elements, stops):
            element.position, element.color = at, rgb(colour) if isinstance(colour, str) else (colour, colour, colour, 1)
        return node.outputs[0]

    def done(self, colour, rough, bump=None, strength=0.2, distance=0.02, **more):
        self.plug(self.shader, 'Base Color', colour)
        self.plug(self.shader, 'Roughness', rough)
        for key, value in more.items():
            self.plug(self.shader, key.replace('_', ' '), value)
        if bump is not None:
            self.plug(self.shader, 'Normal', self.add('Bump', Height=bump, Strength=strength, Distance=distance))
        return self.material


def clay_material(name, tint=False, rough=0.5):
    """Painted clay with a little sheen. The colours are in the points; `tint` takes the colour of the copy too."""
    n = Nodes(name)
    colour = n.add('VertexColor', settings={'layer_name': 'Color'})
    if tint:
        colour = n.mix(1.0, colour, n.add('ObjectInfo', 'Color'), 'MULTIPLY')
    thumb = n.noise(9.0, 2.0)
    colour = n.mix(1.0, colour, n.ramp(thumb, [(0.3, 0.88), (0.7, 1.0)]), 'MULTIPLY')
    return n.done(colour, rough, n.noise(16.0, 3.0), 0.3, 0.03, Specular_IOR_Level=0.3, Coat_Weight=0.0 if tint else 0.12, Coat_Roughness=0.3)


def wood_material(name, colours, plank, grain_along='x', fine=1.0, seams=True, line=None, **more):
    """Boards of lacquered wood, `plank` wide, painted by where a point is. `fine` makes the grain smaller.
    `line` is (colour factor, metal colour): an inlaid line of metal."""
    n = Nodes(name)
    at = n.add('SeparateXYZ', Vector=n.place())
    x, y, z = (at.node.outputs[i] for i in range(3))
    along, across = (x, y) if grain_along == 'x' else (y, x)
    row = n.math('DIVIDE', across, plank)
    board = n.add('TexWhiteNoise', settings={'noise_dimensions': '1D'}, W=n.math('FLOOR', row))
    shift = n.math('MULTIPLY', board, 90.0)

    def grain(long, wide, detail, rough):
        """Noise that is stretched along the wood, and different in every board."""
        where = n.add('CombineXYZ', X=n.math('MULTIPLY', n.math('ADD', along, shift), long * fine), Y=n.math('MULTIPLY', across, wide * fine),
                      Z=n.math('ADD', n.math('MULTIPLY', z, wide * fine), shift))
        return n.noise(1.0, detail, where, rough)
    # The year rings: soft waves that follow each other, as in a sawn board.
    rings = n.math('ADD', n.math('MULTIPLY', n.math('SINE', n.math('MULTIPLY', grain(0.035, 0.3, 2.0, 0.4), 95.0)), 0.5), 0.5)
    fibres, pores = grain(0.5, 9.0, 4.0, 0.65), grain(0.9, 16.0, 2.0, 0.5)
    tone = n.math('ADD', n.math('MULTIPLY', rings, 0.15), n.math('ADD', n.math('MULTIPLY', fibres, 0.67), n.math('MULTIPLY', board, 0.13)))
    colour = n.ramp(tone, [(0.22, colours[0]), (0.48, colours[1]), (0.74, colours[2])])
    colour = n.mix(1.0, colour, n.ramp(pores, [(0.30, 0.62), (0.40, 1.0)]), 'MULTIPLY')
    height = fibres
    if seams:
        part = n.math('FRACT', row)
        edge = n.math('MINIMUM', part, n.math('SUBTRACT', 1.0, part))
        gap = n.ramp(n.math('MULTIPLY', edge, plank), [(0.0, 0.3), (0.06, 1.0)])
        colour = n.mix(1.0, colour, gap, 'MULTIPLY')
        height = n.math('MULTIPLY', gap, n.math('ADD', 0.85, n.math('MULTIPLY', fibres, 0.15)))
    if line:
        metal = line(n, x, y)
        colour = n.mix(metal, colour, rgb('#f2c063'))
        more['Metallic'] = n.math('MULTIPLY', metal, 0.6)
    return n.done(colour, 0.42, height, 0.2, 0.03, Coat_Weight=0.35, Coat_Roughness=0.16, **more)


def brushed(n, colour):
    """Dabs of paint, as a brush leaves them. The land and the sand of the cliff share them, so nobody sees where they meet."""
    bent = n.mix(0.25, n.place(), n.noise(3.0, 2.0).node.outputs[1], 'ADD')
    dab = n.add('SeparateXYZ', Vector=n.add('TexVoronoi', 'Color', Vector=bent, Scale=2.6))
    colour = n.mix(1.0, colour, n.ramp(dab, [(0.0, 0.90), (1.0, 1.05)]), 'MULTIPLY')
    colour = n.mix(1.0, colour, n.ramp(n.noise(1.1, 4.0), [(0.3, 0.86), (0.7, 1.06)]), 'MULTIPLY')
    return n.add('HueSaturation', Color=colour, Saturation=1.12)


def flat_material(name, colour, rough=0.6, **more):
    n = Nodes(name)
    return n.done(rgb(colour), rough, n.noise(14.0), 0.15, 0.02, **more)


# ---------------------------------------------------------------- things

def add_mesh(name, positions, triangles=None, weld=True, smooth_angle=None):
    """A mesh from Board coordinates."""
    p = np.asarray(positions, np.float64).reshape(-1, 3)
    p = np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)
    t = np.arange(len(p)).reshape(-1, 3) if triangles is None else np.asarray(triangles).reshape(-1, 3)
    if weld and triangles is None:
        p, back = np.unique(p.round(5), axis=0, return_inverse=True)
        t = back.reshape(-1)[t]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(p.tolist(), [], t.tolist())
    mesh.validate()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    if smooth_angle is not None:
        select(ob)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    return ob


def select(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def box(name, centre, size, radius, material, segments=4):
    """A box with round edges. Centre and size in Board coordinates (x, y, z)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=spot(*centre))
    ob = bpy.context.object
    ob.name = name
    ob.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, scale=True)
    bevel = ob.modifiers.new('round', 'BEVEL')
    bevel.width, bevel.segments = radius, segments
    bpy.ops.object.modifier_apply(modifier='round')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
    ob.data.materials.append(material)
    return ob


class Models:
    """The clay models of art/out/, loaded once. Copies share their mesh."""

    def __init__(self):
        self.materials = {'clay': clay_material('clay'), 'tint': clay_material('tint', tint=True, rough=0.5)}
        self.meshes = {}

    def parts(self, name):
        if name not in self.meshes:
            path = os.path.join(OUT, name + '.glb')
            if not os.path.exists(path):
                sys.exit(f'{path} is missing. Make the models first, see art/README.md.')
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=path)
            parts = []
            for ob in set(bpy.data.objects) - before:
                if ob.type == 'MESH':
                    kind = 'tint' if ob.name.startswith('tint') else 'clay'
                    mesh = ob.data
                    mesh.transform(ob.matrix_world)
                    mesh.color_attributes[0].name = 'Color'
                    mesh.materials.clear()
                    mesh.materials.append(self.materials[kind])
                    parts.append((kind, mesh))
                bpy.data.objects.remove(ob)
            self.meshes[name] = parts
        return self.meshes[name]

    def put(self, name, at, heading, size, tint='#ffffff', only=None):
        """A copy with its base at `at` (Blender coordinates). `size` is one number, or Board (x, y, z)."""
        sx, sy, sz = size if isinstance(size, (list, tuple)) else (size,) * 3
        copies = []
        for kind, mesh in self.parts(name):
            if only and kind != only:
                continue
            ob = bpy.data.objects.new(f'{name} {kind}', mesh)
            ob.location, ob.scale = at, (sx, sz, sy)
            ob.rotation_euler = (0, 0, -heading)
            ob.color = rgb(tint) if isinstance(tint, str) else tint
            bpy.context.scene.collection.objects.link(ob)
            copies.append(ob)
        return copies


# ---------------------------------------------------------------- the scene

def start(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    cycles = bpy.context.preferences.addons['cycles'].preferences
    try:
        cycles.compute_device_type = 'OPTIX'
        cycles.get_devices()
        for device in cycles.devices:
            device.use = device.type == 'OPTIX'
        scene.cycles.device = 'GPU'
    except TypeError:
        scene.render.threads_mode, scene.render.threads = 'FIXED', 6
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.transparent_max_bounces = 6, 4, 8
    scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
    scene.cycles.filter_width = 1.2
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'

    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.angle, sun.color = SUN['strength'], math.radians(SUN['soft']), rgb(SUN['colour'])[:3]
    ob = bpy.data.objects.new('sun', sun)
    ob.rotation_euler = Vector(spot(*SUN['from'])).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(ob)
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    background = world.node_tree.nodes['Background']
    background.inputs[0].default_value = rgb(SKY['colour'])
    # In a shine the sky is weaker, or it lies as a pale film over every colour.
    ray = world.node_tree.nodes.new('ShaderNodeLightPath')
    dim = world.node_tree.nodes.new('ShaderNodeMapRange')
    dim.inputs['To Min'].default_value, dim.inputs['To Max'].default_value = SKY['strength'], SKY['strength'] * 0.3
    world.node_tree.links.new(ray.outputs['Is Glossy Ray'], dim.inputs['Value'])
    world.node_tree.links.new(dim.outputs[0], background.inputs[1])
    scene.world = world


def sea_picture(scene):
    """The colours of the sea: turquoise at the coast, deep outside, with foam lines. The same recipe as sea.ts, standing still."""
    s = scene['sea']
    size = 48
    w, h = int(s['width'] * size), int(s['depth'] * size)
    x = s['x'] - s['width'] / 2 + (np.arange(w) + 0.5) / size
    z = (s['z'] - s['depth'] / 2 + (np.arange(h) + 0.5) / size)[:, None]
    # How far the coast is. It changes slowly, so a coarse grid is enough.
    gx, gz = np.meshgrid(np.linspace(x[0], x[-1], w // 6), np.linspace(z[0, 0], z[-1, 0], h // 6))
    away = np.full(gx.shape, 1e9)
    coast = np.array(scene['coast'])
    for a, b in zip(coast, np.roll(coast, -1, axis=0)):
        d = b - a
        long = d @ d
        if long < 1e-9:
            continue
        t = np.clip(((gx - a[0]) * d[0] + (gz - a[1]) * d[1]) / long, 0, 1)
        away = np.minimum(away, (gx - a[0] - t * d[0]) ** 2 + (gz - a[1] - t * d[1]) ** 2)
    away = np.sqrt(away)
    rows = np.stack([np.interp(x, gx[0], row) for row in away])
    pos = np.clip((z[:, 0] - gz[0, 0]) / (gz[1, 0] - gz[0, 0]), 0, len(rows) - 1.001)
    low = pos.astype(int)
    away = rows[low] + (rows[low + 1] - rows[low]) * (pos - low)[:, None]

    wobble = 0.10 * np.sin(x * 2.3) + 0.10 * np.sin(z * 2.9) + 0.05 * np.sin(x * 6.1 - z * 5.3)
    swell = np.sin(x * 1.1 + 1.6 * np.sin(z * 0.6)) + np.sin(z * 1.9 + 1.4 * np.sin(x * 0.8)) + 0.6 * np.sin((x + z) * 2.7)
    mix = lambda a, b, t: a + (b - a) * t[..., None]
    colour = mix(np.array([0.150, 0.680, 0.610]), np.array([0.014, 0.290, 0.370]), smoothstep(0.30, 2.2, away + wobble))
    colour = mix(colour, np.array([0.005, 0.105, 0.200]), smoothstep(1.8, 5.2, away + wobble))
    colour = colour * (1 + 0.12 * swell / 2.6)[..., None]
    # Long soft ripples, and small sun glints where they are high.
    ripple = np.sin(z * 5.2 + 1.5 * np.sin(x * 0.62 + 0.4 * z) + 0.7 * np.sin(x * 1.7))
    piece = np.sin(x * 1.25 + 2.2 * np.sin(z * 0.75)) + 0.6 * np.sin(x * 2.9 + z * 2.3)
    colour = colour * (1 + 0.10 * ripple * smoothstep(-1.2, 1.2, piece))[..., None]
    where = np.sin(x * 0.42 + 1.3 * np.sin(z * 0.5)) + np.sin(z * 0.55 - x * 0.2)
    small = np.sin(x * 2.3 + 2.0 * np.sin(z * 2.4))
    glint = smoothstep(0.93, 1.0, ripple) * smoothstep(0.80, 1.0, small) * smoothstep(0.1, 1.2, where) * smoothstep(0.8, 1.6, away)
    colour = colour + np.array([0.20, 0.32, 0.29]) * glint[..., None]
    foam = 1 - smoothstep(0.34, 0.42, away + wobble * 0.7)
    for i, roll in enumerate((0.38, 0.72)):
        line = 1 - smoothstep(0.035, 0.075, np.abs(away + wobble - (1.75 + (0.45 - 1.75) * roll)))
        broken = smoothstep(-0.35, 0.25, np.sin(x * 1.9 + z * 1.3 + i * 2.0) + 0.5 * np.sin(x * 3.7 - z * 4.1))
        foam = np.maximum(foam, line * broken * math.sin(roll * math.pi) * 0.75)
    colour = mix(colour, np.array([0.86, 0.95, 0.90]), foam)

    img = bpy.data.images.new('sea', w, h, float_buffer=True)
    img.colorspace_settings.name, img.alpha_mode = 'Linear Rec.709', 'CHANNEL_PACKED'
    # The fourth channel says how shallow the water is, for the net of light on the bottom.
    shallow = (1 - smoothstep(0.5, 2.4, away + wobble)) * (1 - foam)
    img.pixels.foreach_set(np.concatenate([colour, shallow[..., None]], axis=-1).astype(np.float32)[::-1].ravel())
    img.pack()
    return img


def picture_on(n, img, rect):
    """A picture laid on the Board from above. `rect` is [west, north, width, depth]."""
    west, north, width, depth = rect
    at = n.add('SeparateXYZ', Vector=n.place())
    u = n.math('DIVIDE', n.math('SUBTRACT', at, west), width)
    v = n.math('DIVIDE', n.math('ADD', at.node.outputs[1], north + depth), depth)
    return n.add('TexImage', settings={'image': img, 'extension': 'EXTEND'}, Vector=n.add('CombineXYZ', X=u, Y=v))


def tray_parts(scene):
    """The wooden tray under the sea: name, centre, size and edge radius, in Board coordinates."""
    s = scene['sea']
    w, d, x, z = s['width'], s['depth'], s['x'], s['z']
    wide = 1.05
    return [
        ('foot', (x, -2.38, z), (w + 2.7, 1.88, d + 2.7), 0.48),
        ('brass', (x, -1.55, z), (w + 2.4, 0.2, d + 2.4), 0.08),
        ('rail', (x, -1.1, z - d / 2 - wide / 2), (w + 2 * wide, 0.95, wide), 0.2),
        ('rail', (x, -1.1, z + d / 2 + wide / 2), (w + 2 * wide, 0.95, wide), 0.2),
        ('side rail', (x - w / 2 - wide / 2, -1.1, z), (wide, 0.95, d), 0.2),
        ('side rail', (x + w / 2 + wide / 2, -1.1, z), (wide, 0.95, d), 0.2),
    ]


def build(scene):
    """Puts everything on the Table. Returns the objects in groups, so each picture can hide what it does not show."""
    models = Models()
    groups = {'props': [], 'ground': [], 'solids': [], 'tableProps': [], 'table': []}
    s = scene['sea']

    # The Table.
    bpy.ops.mesh.primitive_plane_add(size=420, location=spot(0, scene['heights']['table'], 0))
    table = bpy.context.object
    table.data.materials.append(wood_material('table', ('#5c3520', '#8d5a36', '#b98450'), 6.4))
    groups['table'].append(table)
    rail = ('#4d2611', '#80451f', '#ad6a34')

    def brass_line(n, x, y):
        """A thin line round the frame, in the middle of the rails."""
        aside = n.math('SUBTRACT', n.math('ABSOLUTE', n.math('SUBTRACT', x, s['x'])), s['width'] / 2)
        back = n.math('SUBTRACT', n.math('ABSOLUTE', n.math('ADD', y, s['z'])), s['depth'] / 2)
        away = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('MAXIMUM', aside, back), 0.36))
        return n.ramp(away, [(0.035, 1.0), (0.05, 0.0)])
    woods = {'foot': flat_material('foot', '#5a2c19', 0.4, Coat_Weight=0.3), 'brass': flat_material('brass', '#f0bd5c', 0.3, Metallic=0.6),
             'rail': wood_material('rail', rail, 3.0, fine=1.6, seams=False, line=brass_line),
             'side rail': wood_material('side rail', rail, 3.0, 'y', fine=1.6, seams=False, line=brass_line)}
    for name, centre, size, radius in tray_parts(scene):
        groups['solids'].append(box(name, centre, size, radius, woods[name]))

    # The sea.
    sea = add_mesh('sea', [(s['x'] + a * s['width'] / 2, scene['heights']['sea'], s['z'] + b * s['depth'] / 2) for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))], [0, 1, 2, 0, 2, 3])
    n = Nodes('sea')
    colour = picture_on(n, sea_picture(scene), [s['x'] - s['width'] / 2, s['z'] - s['depth'] / 2, s['width'], s['depth']])
    bent = n.mix(0.22, n.place(), n.noise(1.3, 2.0).node.outputs[1], 'ADD')
    net = n.add('TexVoronoi', settings={'feature': 'DISTANCE_TO_EDGE'}, Vector=bent, Scale=1.9)
    net = n.math('MULTIPLY', n.ramp(net, [(0.0, 1.0), (0.10, 0.0)]), n.math('MULTIPLY', colour.node.outputs[1], 0.30))
    colour = n.mix(net, colour, (0.55, 0.95, 0.85, 1))
    waves = n.math('ADD', n.noise(1.6, 3.0), n.math('MULTIPLY', n.noise(3.5, 2.0, n.stretched((0.5, 1.4, 1))), 0.5))
    sea.data.materials.append(n.done(colour, 0.16, waves, 0.35, 0.12, IOR=1.33))
    groups['ground'].append(sea)

    # The land.
    for i, layer in enumerate(scene['cliffs']):
        ob = add_mesh('cliff', layer['position'], smooth_angle=40)
        n = Nodes('cliff')
        # Layers of earth, one on the other, a little uneven.
        height = n.math('ADD', n.add('SeparateXYZ', Vector=n.place()).node.outputs[2], n.math('MULTIPLY', n.noise(0.7, 3.0), 0.35))
        bands = n.noise(1.0, 2.0, n.add('CombineXYZ', Z=n.math('MULTIPLY', height, 6.5)))
        paint = n.ramp(bands, [(0.34, 0.62), (0.46, 0.95), (0.60, 1.08)])
        paint = n.mix(1.0, rgb(layer['colour']), paint, 'MULTIPLY')
        up = n.ramp(n.add('SeparateXYZ', Vector=n.place().node.outputs['Normal']).node.outputs[2], [(0.3, 0.0), (0.85, 1.0)])
        paint = n.mix(up, n.add('HueSaturation', Color=paint, Saturation=1.12), brushed(n, rgb(layer['colour'])))
        relief = n.math('MULTIPLY', n.math('ADD', bands, n.noise(4.0)), n.math('SUBTRACT', 1.0, up))
        ob.data.materials.append(n.done(paint, 0.7, relief, 0.5, 0.08, Specular_IOR_Level=0.25))
        groups['solids'].append(ob)
    land = add_mesh('land', scene['land']['position'], scene['land']['index'], smooth_angle=80)
    paint = land.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    colours = np.ones((len(land.data.vertices), 4), np.float32)
    colours[:, :3] = np.array(scene['land']['colour'], np.float32).reshape(-1, 3)
    paint.data.foreach_set('color', colours.ravel())
    n = Nodes('land')
    fields = bpy.data.images.load(os.path.join(WORK, 'fields.png'))
    colour = n.mix(1.0, n.add('VertexColor', settings={'layer_name': 'Color'}), picture_on(n, fields, scene['fields']['rect']), 'MULTIPLY')
    colour = brushed(n, colour)
    # Small tufts where the ground is green.
    parts = n.add('SeparateColor', Color=colour)
    green = n.ramp(n.math('SUBTRACT', parts.node.outputs[1], parts), [(0.04, 0.0), (0.16, 1.0)])
    dots = n.add('TexVoronoi', 'Distance', Vector=n.place(), Scale=3.2)
    some = n.math('GREATER_THAN', n.add('SeparateXYZ', Vector=dots.node.outputs[1]), 0.55)
    tuft = n.math('MULTIPLY', n.math('MULTIPLY', n.ramp(dots, [(0.10, 1.0), (0.22, 0.0)]), some), green)
    colour = n.mix(n.math('MULTIPLY', tuft, 0.55), colour, rgb('#5d9f45'))
    bumps = n.math('ADD', n.noise(5.0, 4.0), n.math('MULTIPLY', tuft, 0.9))
    land.data.materials.append(n.done(colour, 0.7, bumps, 0.4, 0.06, Specular_IOR_Level=0.25))
    water = add_mesh('water', scene['water'], weld=False)
    n = Nodes('water')
    calm = n.noise(1.4, 2.0)
    water.data.materials.append(n.done(n.ramp(calm, [(0.32, '#1c93ab'), (0.66, '#3cbcc0')]), 0.16, n.noise(4.0, 2.0), 0.2, 0.04))
    groups['ground'] += [land, water, roadbeds(scene)]

    # Tracks and Props.
    sizes, base = scene['sizes'], scene['heights']['land']
    for slot in scene['slots']:
        at = spot(slot['x'], base, slot['z'])
        groups['props'] += models.put('track', at, slot['heading'], sizes['track'], only='clay')
        groups['props'] += models.put('track', at, slot['heading'], sizes['inlay'], inlay(slot['colour']), only='tint')
    for p in scene['placements']:
        groups['props'] += models.put(p['model'], spot(p['x'], p['y'], p['z']), p['heading'], p['size'], p['tint'])
    for p in scene['tableProps']:
        groups['tableProps'] += models.put(p['model'], spot(p['x'], p['y'], p['z']), p['heading'], p['size'], p['tint'])
    return groups


def inlay(colour):
    """The clay of an inlay. The warm sun would turn yellow to mustard and the look would bleach a bright colour,
    so the clay is a little cooler and darker. White stays bright and grey goes darker: they must not look alike."""
    clay = np.array(rgb(colour))
    cool = np.array({'#fffdf6': [0.94, 1.0, 1.12], '#8f9296': [0.70, 0.78, 0.86]}.get(colour, [0.80, 0.90, 0.95]))
    return (*np.minimum(clay[:3] * cool, 1), 1)


def roadbeds(scene):
    """The worn gravel path under each Track."""
    points, triangles, uv = [], [], []
    y = scene['heights']['land'] + 0.01
    for row, line in enumerate(scene['roadbeds']):
        for i, p in enumerate(line):
            base = len(points)
            for side in (-1, 1):
                points.append((p['x'] + side * p['sideX'], y, p['z'] + side * p['sideZ']))
                uv.append((p['along'] + row * 20, side * 0.5))
            if i > 0:
                triangles += [base - 2, base - 1, base, base - 1, base + 1, base]
    ob = add_mesh('roadbed', points, triangles)
    layer = ob.data.uv_layers.new(name='path')
    corner = np.empty(len(ob.data.loops), np.int32)
    ob.data.loops.foreach_get('vertex_index', corner)
    layer.data.foreach_set('uv', np.array(uv, np.float32)[corner].ravel())
    n = Nodes('roadbed')
    at = n.add('SeparateXYZ', Vector=n.add('UVMap', settings={'uv_map': 'path'}))
    aside = n.math('ADD', n.math('ABSOLUTE', at.node.outputs[1]), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(4.0), 0.5), 0.22))
    alpha = n.ramp(aside, [(0.24, 0.55), (0.42, 0.0)])
    ob.data.materials.append(n.done((0.30, 0.20, 0.115, 1), 0.9, Alpha=alpha))
    return ob


def show(groups, *seen):
    """Only these groups are in the picture. The rest still throws shadows and colours the light."""
    for name, objects in groups.items():
        for ob in objects:
            ob.visible_camera = name in seen


def camera(kind, at, rotation, **settings):
    scene = bpy.context.scene
    data = bpy.data.cameras.new('camera')
    data.type, data.sensor_fit, data.sensor_width, data.clip_start, data.clip_end = kind, 'HORIZONTAL', 36, 1, 1000
    for key, value in settings.items():
        setattr(data, key, value)
    ob = bpy.data.objects.new('camera', data)
    ob.location, ob.rotation_euler = at, rotation
    scene.collection.objects.link(ob)
    scene.camera = ob


def photo_camera(photo, focal, width):
    eye = photo['eye']
    camera('PERSP', spot(eye['x'], eye['y'], eye['z']), (photo['tilt'], 0, 0), lens=focal / width * 36)


def from_above(picture, groups, *seen):
    """Only the groups `seen`, from straight above, in the light that all the others leave them."""
    (west, north, width, depth), scale = picture
    size = round(width * scale), round(depth * scale)
    show(groups, *seen)
    camera('ORTHO', spot(west + width / 2, 60, north + depth / 2), (0, 0, 0), ortho_scale=width)
    img = render(*size)
    # Under a thing it is pitch black. A little light there keeps black rims away from the feet of the things.
    others = [ob for name, objects in groups.items() if name not in seen for ob in objects]
    for ob in others:
        ob.hide_render = True
    plain = render(*size)
    for ob in others:
        ob.hide_render = False
    return look(np.maximum(img, 0.22 * plain))[..., :3]


# ---------------------------------------------------------------- steps that show the whole Board

def step_photo(scene, groups):
    photo = scene['photo']
    show(groups, *groups)
    photo_camera(photo, photo['focal'], photo['width'])
    img = lens(look(render(photo['width'], photo['height']))[..., :3], scene, 1)
    np.save(os.path.join(WORK, 'photo.npy'), img)
    save('photo.webp', img, 82)
    save('photo-small.webp', smaller(img, 2, 5), 68)


def step_table(scene, groups):
    photo = scene['photo']
    t = photo['table']
    show(groups, *groups)
    photo_camera(photo, photo['focal'] / t['scale'], t['width'])
    save('table.webp', lens(look(render(t['width'], t['height']))[..., :3], scene, t['scale']), 70)


def step_ground(scene, groups):
    save('ground.webp', from_above(GROUND, groups, 'ground', 'solids', 'table'), 86)
    note('ground', {'rect': GROUND[0]})


def step_tabletop(scene, groups):
    save('tabletop.webp', from_above(TABLETOP, groups, 'table'), 64)
    note('tabletop', {'rect': TABLETOP[0]})


def step_glb(scene, groups):
    """ground.glb: `land` and `sea` wear ground.webp, laid on from above. `sides` are the steep parts, which that
    picture cannot show: their light is in their points, already as the eye should see it."""
    for ob in groups['solids']:
        ob.hide_render = True
    parts = []
    for name, centre, size, radius in tray_parts(scene):
        parts.append(box(name, centre, size, radius, next(o for o in groups['solids'] if o.name.startswith(name)).data.materials[0], 2))
        # Points along the boards, so the light on them can change.
        select(parts[-1])
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        for axis in (0, 1):
            for i in range(1, 9 if size[0 if axis == 0 else 2] > 10 else 1):
                middle = spot(*centre)
                at = list(middle)
                at[axis] += (i / 9 - 0.5) * (size[0] if axis == 0 else size[2])
                bpy.ops.mesh.select_all(action='SELECT')
                bpy.ops.mesh.bisect(plane_co=[at[0], at[1], at[2]], plane_no=(1, 0, 0) if axis == 0 else (0, 1, 0))
        bpy.ops.object.mode_set(mode='OBJECT')
    cliffs = [o for o in groups['solids'] if o.name.startswith('cliff')]
    for layer, fine in zip(scene['simpleCliffs'], cliffs):
        ob = add_mesh('simple cliff', layer['position'], smooth_angle=40)
        ob.data.materials.append(fine.data.materials[0])
        parts.append(ob)
    select(*parts)
    bpy.ops.object.join()
    sides = bpy.context.object
    # Leave out what nobody sees: undersides, and what is under the sea or the land.
    sea = scene['heights']['sea']
    s = scene['sea']
    def keep(face):
        c = face.calc_center_median()
        if face.normal.z < -0.3:
            return False
        over_sea = abs(c.x - s['x']) < s['width'] / 2 and abs(-c.y - s['z']) < s['depth'] / 2
        return not (over_sea and max(v.co.z for v in face.verts) < sea)
    split(sides, keep)
    paint = sides.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    sides.data.color_attributes.active_color = paint
    select(sides)
    bpy.ops.object.bake(type='COMBINED', target='VERTEX_COLORS')
    colours = np.empty(len(sides.data.vertices) * 4, np.float32)
    paint.data.foreach_get('color', colours)
    colours = np.clip(look(colours.reshape(-1, 4)), 0, 1)
    colours[:, 3] = 1
    paint.data.foreach_set('color', colours.ravel())

    # What lies flat goes to the picture. The round rims do not: the picture shows the sea right beside them.
    tops = sides.copy()
    tops.data = sides.data.copy()
    bpy.context.scene.collection.objects.link(tops)
    split(tops, lambda f: f.normal.z > 0.95)
    split(sides, lambda f: f.normal.z <= 0.95)
    fine = next(o for o in groups['ground'] if o.name == 'land')
    land = fine.copy()
    land.data = fine.data.copy()
    bpy.context.scene.collection.objects.link(land)
    fewer = land.modifiers.new('fewer', 'DECIMATE')
    fewer.ratio = 6000 / len(land.data.polygons)
    select(land)
    bpy.ops.object.modifier_apply(modifier='fewer')
    select(land, tops)
    bpy.ops.object.join()
    water = next(o for o in groups['ground'] if o.name == 'sea').copy()
    water.data = water.data.copy()
    bpy.context.scene.collection.objects.link(water)

    west, north, width, depth = GROUND[0]
    for ob, name in ((land, 'land'), (water, 'sea'), (sides, 'sides')):
        for old in [o for o in bpy.data.objects if o.name == name and o != ob]:
            old.name = 'fine ' + name
        ob.name = ob.data.name = name
        mesh = ob.data
        mesh.materials.clear()
        mesh.materials.append(bpy.data.materials.new('picture' if name != 'sides' else 'light'))
        for poly in mesh.polygons:
            poly.material_index = 0
        while mesh.uv_layers:
            mesh.uv_layers.remove(mesh.uv_layers[0])
        if name == 'sides':
            continue
        while mesh.color_attributes:
            mesh.color_attributes.remove(mesh.color_attributes[0])
        corner = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get('vertex_index', corner)
        co = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)[corner]
        uv = np.stack([(co[:, 0] - west) / width, 1 - (-co[:, 1] - north) / depth], axis=1)
        mesh.uv_layers.new(name='picture').data.foreach_set('uv', uv.astype(np.float32).ravel())
    select(land, water, sides)
    big = os.path.join(WORK, 'ground.glb')
    bpy.ops.export_scene.gltf(filepath=big, export_format='GLB', use_selection=True, export_yup=True, export_normals=False, export_texcoords=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
    small = os.path.join(PUBLIC, 'ground.glb')
    cli = os.path.join(ROOT, 'node_modules', 'gltfpack', 'cli.js')
    # -kv: keep the picture's place on the mesh, though the file has no picture. -vtf: as plain numbers, or it would need a picture to be read.
    subprocess.run(['node', cli, '-i', big, '-o', small, '-cc', '-kn', '-km', '-kv', '-vtf', '-vc', '12'], check=True)
    count = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (land, water, sides)}
    print(f'MODEL ground.glb: triangles {count}, {os.path.getsize(small) / 1000:.0f} kB')
    for ob in (land, water, sides):
        bpy.data.objects.remove(ob)
    for ob in groups['solids']:
        ob.hide_render = False


def split(ob, keep):
    """Deletes every face that `keep` says no to."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


# ---------------------------------------------------------------- sprites

SPACE = 4  # Board units between two things that wait for their picture, so no shadow reaches the next one.
HEADINGS = 48


def row(scene, unit, count, put, floor=True, catch=False):
    """`count` small pictures through the Photo camera, as if each thing stood in the middle of the Board.
    `put(i, at)` places number i with its base at `at`. The base is in the middle of each picture."""
    made = []
    for i in range(count):
        made += put(i, ((i - (count - 1) / 2) * SPACE, 0, 0))
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -0.13 if not catch else 0))
        plane = bpy.context.object
        plane.scale = (count * SPACE + 20, 40, 1)
        plane.data.materials.append(flat_material('meadow', '#b9b070'))
        plane.is_shadow_catcher = catch
        plane.visible_camera = catch
        made.append(plane)
    tilt = scene['photo']['tilt']
    camera('ORTHO', (0, -60 * math.sin(tilt), 60 * math.cos(tilt)), (tilt, 0, 0), ortho_scale=count * SPACE)
    side = SPACE * unit
    img = render(count * side, side)
    for ob in made:
        bpy.data.objects.remove(ob)
    if catch:
        # Far from the thing its shadow is too weak to see, but it would make the cell big.
        img[..., 3] = np.clip((img[..., 3] - 0.05) / 0.95, 0, 1)
    return np.stack(np.split(img, count, axis=1))


def crop(frames):
    """Cuts all pictures to the same smallest box. Returns them, and where the base of the thing is in it."""
    seen = np.argwhere(frames[..., 3].max(axis=0) > 0.03)
    (top, left), (bottom, right) = np.maximum(seen.min(axis=0) - 2, 0), seen.max(axis=0) + 3
    middle = frames.shape[1] // 2
    return frames[:, top:bottom, left:right], [int(middle - left), int(middle - top)]


def step_trains(scene):
    """Each Wagon twice: once with its coloured part black, once white. In linear light a Wagon in the colour C
    is black + C * (white - black)."""
    models, unit = Models(), 44
    kinds = ['loco', 'coach', 'freight', 'caboose']
    halves = []
    for tint in ('#000000', '#ffffff'):
        for kind in kinds:
            halves.append(row(scene, unit, HEADINGS, lambda i, at: models.put(kind, at, i * math.tau / HEADINGS, scene['sizes']['wagon'], tint)))
    frames, anchor = crop(np.concatenate(halves))
    half = len(frames) // 2
    # Both halves have one outline, or a wagon would get a dark rim.
    frames[half:, ..., 3] = frames[:half, ..., 3]
    columns = 24
    sheet = grid(look(frames), columns)
    save('trains.webp', sheet, 72)
    note('trains', {'unit': unit, 'cell': [frames.shape[2], frames.shape[1]], 'anchor': anchor, 'columns': columns, 'headings': HEADINGS,
                    'kinds': kinds, 'white': sheet.shape[0] // 2})


def grid(frames, columns):
    count, h, w, c = frames.shape
    rows = -(-count // columns)
    sheet = np.zeros((rows * h, columns * w, c), np.float32)
    for i, frame in enumerate(frames):
        y, x = divmod(i, columns)
        sheet[y * h:(y + 1) * h, x * w:(x + 1) * w] = frame
    return sheet


def step_extras(scene):
    models = Models()
    entries = {}

    def model(name, places, unit=60, catch=False):
        entries[name] = (unit, look(row(scene, unit, len(places), lambda i, at: models.put(name, at, places[i], 1), catch=catch, floor=catch)))
    for name in ('sailboat', 'whale'):
        model(name, [b['heading'] for b in scene['boats'] if b['model'] == name], catch=True)
    model('cloud', [0])
    model('balloon', [0])

    def blades(i, at):
        obs = models.put('windmill-blades', at, 0, 1)
        for ob in obs:
            ob.rotation_euler = (0, i * math.tau / 4 / 8, 0)
        return obs
    entries['windmill-blades'] = (60, look(row(scene, 60, 8, blades, floor=False)))

    def shadow(i, at):
        obs = models.put('coach', at, i * math.tau / HEADINGS, scene['sizes']['wagon'])
        for ob in obs:
            ob.visible_camera = False
        return obs
    shade = row(scene, 44, HEADINGS // 2, shadow, catch=True)
    shade[..., 3] = np.moveaxis(blurred(np.moveaxis(shade[..., 3], 0, -1), [1.3])[0], -1, 0)
    shade[..., :3] = 0
    # A browser lays black over a picture in sRGB, which looks darker than light does.
    shade[..., 3] = 1 - (1 - np.clip(shade[..., 3], 0, 0.98)) ** (1 / 2.2)
    entries['train-shadow'] = (44, shade)

    def puff(i, at):
        balls = []
        for x, y, z, r in ((0, 0, 0, 0.78), (0.30, 0.1, 0.10, 0.60), (-0.30, 0.05, -0.05, 0.60), (0.05, 0, 0.24, 0.60)):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(at[0] + x, at[1] + y, at[2] + z), segments=48, ring_count=24)
            ob = bpy.context.object
            bpy.ops.object.shade_smooth()
            ob.data.materials.append(flat_material('smoke', '#fff7e8', 0.95))
            balls.append(ob)
        return balls
    smoke = look(row(scene, 40, 1, puff, floor=False))
    # One soft cloud: the creases between the balls and the edge melt away.
    edge = smoke[0][..., 3:]
    colour, soft = blurred(np.concatenate([smoke[0][..., :3] * edge, edge], axis=-1), [3.5])[0][..., :3], blurred(edge, [5])[0]
    smoke[0][..., :3] = colour / np.maximum(blurred(edge, [3.5])[0], 1e-3)
    smoke[0][..., 3:] = np.clip(soft * 1.5 - 0.5, 0, 1) * 0.92
    entries['smoke'] = (40, smoke)

    # One under the other, each kind in its own rows.
    width, y, placed, layout = 1024, 0, [], {}
    for name, (unit, frames) in entries.items():
        frames, anchor = crop(frames)
        count, h, w, _ = frames.shape
        columns = min(count, width // w)
        placed.append((y, grid(frames, columns)))
        layout[name] = {'y': y, 'unit': unit, 'cell': [w, h], 'anchor': anchor, 'columns': columns, 'frames': count}
        y += placed[-1][1].shape[0]
    sheet = np.zeros((y, max(p.shape[1] for _, p in placed), 4), np.float32)
    for top, part in placed:
        sheet[top:top + part.shape[0], :part.shape[1]] = part
    save('extras.webp', sheet, 84, 50)
    note('extras', layout)


# ---------------------------------------------------------------- baked.json

def note(key, value):
    """Writes one part of baked.json and leaves the rest."""
    data = {}
    if os.path.exists(BAKED):
        with open(BAKED) as f:
            data = json.load(f)
    data[key] = value
    order = ['ground', 'tabletop', 'trains', 'extras', 'placements']
    lines = []
    for k in [k for k in order if k in data]:
        v = data[k]
        if k in ('extras', 'placements'):
            inside = ',\n'.join(f'    {json.dumps(name)}: {json.dumps(part, separators=(",", ":"))}' for name, part in v.items())
            lines.append(f'  {json.dumps(k)}: {{\n{inside}\n  }}')
        else:
            lines.append(f'  {json.dumps(k)}: {json.dumps(v)}')
    with open(BAKED, 'w') as f:
        f.write('{\n' + ',\n'.join(lines) + '\n}\n')


def note_placements(scene):
    """[x, y, z, size, heading] for each copy of a model, and its colour if it has one."""
    out = {}
    for p in scene['placements']:
        numbers = [round(p[k], 2 if k in ('size', 'heading') else 3) for k in ('x', 'y', 'z', 'size', 'heading')]
        numbers = [int(v) if v == int(v) else v for v in numbers]
        out.setdefault(p['model'], []).append(numbers + ([p['tint']] if p['tint'] != '#ffffff' else []))
    note('placements', out)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    samples = 64
    if '--samples' in args:
        at = args.index('--samples')
        samples = int(args[at + 1])
        del args[at:at + 2]
    whole = {'photo': step_photo, 'table': step_table, 'ground': step_ground, 'tabletop': step_tabletop, 'glb': step_glb}
    sprites = {'trains': step_trains, 'extras': step_extras}
    unknown = [a for a in args if a not in whole and a not in sprites]
    if unknown:
        sys.exit(f'Unknown steps: {unknown}')
    os.makedirs(PUBLIC, exist_ok=True)
    with open(os.path.join(WORK, 'scene.json')) as f:
        scene = json.load(f)
    s = scene['sea']
    scene['tray'] = [s['x'] - s['width'] / 2 - 1.35, s['z'] - s['depth'] / 2 - 1.35, s['x'] + s['width'] / 2 + 1.35, s['z'] + s['depth'] / 2 + 1.35]
    note_placements(scene)
    wanted = [a for a in whole if not args or a in args]
    if wanted:
        start(samples)
        groups = build(scene)
        for name in wanted:
            print(f'STEP {name}', flush=True)
            whole[name](scene, groups)
    wanted = [a for a in sprites if not args or a in args]
    if wanted:
        start(samples * 2)
        bpy.context.scene.render.film_transparent = True
        for name in wanted:
            print(f'STEP {name}', flush=True)
            sprites[name](scene)


if __name__ == '__main__':
    main()
