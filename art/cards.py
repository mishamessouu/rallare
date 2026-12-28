"""The pictures: Train card art, the card back, the Destination ticket, the link preview and the icon.

    blender -b --factory-startup -P art/cards.py -- [red orange ... wild back ticket social icon]

Each colour card is a small clay stage: one wagon with a load in the card's colour, hills in the
same hue, and a calm sky on top, where the HUD puts the Colour symbol.
"""
import math
import os
import random
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import clay  # noqa: E402
import trains  # noqa: E402
from trains import BALLAST, BRASS, CREAM, IRON, SLEEPER, SOOT, WOOD, arch_roof, bogies, frame, turned  # noqa: E402

trains.FINE = 3
PUBLIC = os.path.join(clay.ROOT, 'apps', 'client', 'public')
RAINBOW = ['#d8402f', '#ee8a26', '#f3c92c', '#3fa64f', '#3570d4', '#8a50c8']


class Piece(clay.Model):
    """A model that joins the scene instead of starting a new one."""

    def __init__(self):
        self.name = 'piece'
        self.parts = {'clay': [], 'tint': []}


def put(build, at=(0, 0, 0), turn=0, tint='#ffffff', scale=1):
    piece = Piece()
    build(piece)
    for ob in piece._join():
        ob.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(scale, 4)
        if ob.name.startswith('tint'):
            tree = ob.data.materials[0].node_tree
            shader = tree.nodes['Principled BSDF']
            for link in list(shader.inputs['Base Color'].links):
                tree.links.remove(link)
            shader.inputs['Base Color'].default_value = clay.rgb(tint)
        ob.name = 'placed'


def light(at, to, energy, size, colour):
    data = bpy.data.lights.new('light', 'AREA')
    data.energy, data.size, data.color = energy, size, colour
    ob = bpy.data.objects.new('light', data)
    ob.location = at
    ob.rotation_euler = (Vector(to) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(ob)


def shoot(path, size, eye, target, lens=60, limit=11, sky='#ffffff', fill=0.6, ortho=None):
    """Render, then lower the quality until the file is under `limit` kB."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = clay.rgb(sky)
    world.node_tree.nodes['Background'].inputs[1].default_value = fill
    scene.world = world
    data = bpy.data.cameras.new('camera')
    data.lens, data.clip_end = lens, 200
    if ortho:
        data.type, data.ortho_scale = 'ORTHO', ortho
    camera = bpy.data.objects.new('camera', data)
    camera.location = eye
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    devices = bpy.context.preferences.addons['cycles'].preferences
    try:
        devices.compute_device_type = 'OPTIX'
        devices.get_devices()
        for device in devices.devices:
            device.use = device.type == 'OPTIX'
        scene.cycles.device = 'GPU'
    except TypeError:
        pass
    scene.cycles.samples, scene.cycles.use_denoising = 160, True
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x, scene.render.resolution_y = size
    settings = scene.render.image_settings
    settings.file_format = {'webp': 'WEBP', 'jpg': 'JPEG', 'png': 'PNG'}[path.rsplit('.', 1)[1]]
    settings.color_mode, settings.compression = 'RGB', 100
    os.makedirs(os.path.dirname(path), exist_ok=True)
    try:
        bpy.ops.render.render()
    except RuntimeError:  # the graphics card is full
        scene.cycles.device = 'CPU'
        bpy.ops.render.render()
    for quality in range(92, 20, -4):
        settings.quality = quality
        bpy.data.images['Render Result'].save_render(path, scene=scene)
        if path.endswith('.png') or os.path.getsize(path) <= limit * 1024:
            break
    print(f'PICTURE {os.path.basename(path)}: {os.path.getsize(path) / 1024:.1f} kB, quality {quality}')


# The wagons. All are about 1 long, like the ones on the Board.

def tray(m, colour, trim=CREAM, height=0.27):
    """An open wagon with thick walls."""
    frame(m)
    bogies(m, (-0.31, 0.31))
    z = 0.225 + height / 2
    m.box((0, 0, 0.23), (1.0, 0.44, 0.09), colour, 0.02)
    for y in (-0.205, 0.205):
        m.box((0, y, z), (1.0, 0.075, height), colour, 0.024, segments=3)
        for x in (-0.3, 0, 0.3):
            m.box((x, y * 1.18, z), (0.065, 0.035, height - 0.04), trim, 0.012)
    for x in (-0.465, 0.465):
        m.box((x, 0, z + 0.015), (0.075, 0.46, height + 0.05), colour, 0.024, segments=3)


def red(m):
    body, dark = '#de3f2e', '#a82a20'
    frame(m)
    bogies(m, (-0.31, 0.31))
    m.box((0, 0, 0.45), (0.98, 0.46, 0.52), body, 0.035, segments=3)
    arch_roof(m, 0, 0.69, 1.04, 0.53, 0.14, CREAM, 0.02)
    for y in (-0.235, 0.235):
        m.box((0, y, 0.44), (0.32, 0.03, 0.44), CREAM, 0.012)
        m.box((0, y * 1.05, 0.44), (0.25, 0.03, 0.37), dark, 0.01)
        for tilt in (-1, 1):
            m.box((0, y * 1.1, 0.44), (0.4, 0.02, 0.045), CREAM, 0.008, rot=(0, tilt * 54, 0))
        for x in (-0.33, 0.33):
            m.box((x, y, 0.44), (0.045, 0.025, 0.42), dark, 0.008)


def pumpkin(m, at, size, turn):
    skin, light_skin = '#f07f1c', '#f7982f'
    for i in range(8):
        a = math.radians(turn + i * 45)
        m.ball((at[0] + math.cos(a) * size * 0.42, at[1] + math.sin(a) * size * 0.42, at[2]),
               (size * 0.6, size * 0.6, size * 0.78), skin if i % 2 else light_skin, 3)
    m.cyl((at[0], at[1], at[2] + size * 0.85), size * 0.14, size * 0.45, '#5b8a3a', top=size * 0.09, sides=10, rot=(14, 10, 0))


def orange(m):
    tray(m, '#e36f1a', height=0.2)
    for i, (x, y, z, size) in enumerate(((-0.28, -0.02, 0.45, 0.17), (0.3, 0, 0.45, 0.16), (0.02, -0.03, 0.49, 0.19), (0.17, 0.05, 0.68, 0.13), (-0.14, 0.05, 0.69, 0.14))):
        pumpkin(m, (x, y, z), size, i * 17)


def yellow(m):
    body = '#edb91c'
    frame(m)
    bogies(m, (-0.31, 0.31))
    m.prism([(-0.36, 0.2), (0.36, 0.2), (0.51, 0.36), (0.51, 0.58), (-0.51, 0.58), (-0.51, 0.36)], 0.46, body, bevel=0.03)
    m.box((0, 0, 0.58), (1.04, 0.5, 0.05), CREAM, 0.018)
    for y in (-0.235, 0.235):
        for x in (-0.27, 0, 0.27):
            m.box((x, y, 0.43), (0.05, 0.03, 0.26), CREAM, 0.01)
    m.ball((0, 0, 0.58), (0.46, 0.21, 0.17), '#f6d256', 4)
    dice = random.Random(4)
    for _ in range(230):
        a, r = dice.uniform(0, math.tau), math.sqrt(dice.random()) * 0.95
        x, y = math.cos(a) * r, math.sin(a) * r
        m.ball((x * 0.46, y * 0.21, 0.585 + 0.17 * math.sqrt(1 - r * r)), (0.026, 0.017, 0.015),
               dice.choice(('#f9dc6b', '#eebf35', '#fbe690')), 1, rot=(0, 0, dice.uniform(0, 180)))
    # A sheaf of wheat on top.
    for i in range(5):
        lean = (i - 2) * 17
        a = math.radians(lean)
        y = 0.03 * (i % 2)
        m.cyl((math.sin(a) * 0.16, y, 0.68 + math.cos(a) * 0.16), 0.014, 0.36, '#c98f1c', sides=8, bevel=0, rot=(0, lean, 0))
        for k in range(4):  # an ear: fat grains in pairs
            for side in (-1, 1):
                out, along = side * 0.03, 0.3 + k * 0.042
                m.ball((math.sin(a) * along + math.cos(a) * out, y, 0.68 + math.cos(a) * along - math.sin(a) * out),
                       (0.022, 0.026, 0.04), '#fff0a0' if k % 2 else '#ffe066', 2, rot=(0, lean + side * 28, 0))


def green(m):
    tray(m, '#3fa04c', height=0.17)
    m.box((0, 0, 0.3), (0.86, 0.36, 0.1), WOOD, 0)
    for x, y, size, colour in ((-0.29, 0.03, 0.9, '#2f8a45'), (0.02, -0.02, 1.12, '#3b9a4d'), (0.31, 0.03, 0.85, '#58ad4e')):
        turned(m, [(0.035, 0.3), (0.035, 0.42)], SLEEPER, (x, y, 0), 'z', 5)
        for low, wide in ((0.38, 0.185), (0.52, 0.15), (0.65, 0.11)):
            z = 0.3 + (low - 0.3) * size
            w = wide * size
            turned(m, [(0, z + 0.01), (w * 0.9, z), (w, z + 0.02), (w * 0.93, z + 0.045), (0.03, z + 0.2 * size), (0, z + 0.215 * size)], colour, (x, y, 0), 'z', 9)


def blue(m):
    body = '#2f6ddb'
    frame(m, 0.98)
    bogies(m, (-0.31, 0.31))
    m.box((0, 0, 0.215), (1.0, 0.4, 0.05), IRON, 0.015)
    turned(m, [(0, -0.5), (0.13, -0.49), (0.21, -0.45), (0.25, -0.39), (0.25, 0.39), (0.21, 0.45), (0.13, 0.49), (0, 0.5)], body, (0, 0, 0.49), sides=16)
    for x in (-0.3, 0.3):
        turned(m, [(0.25, x - 0.04), (0.264, x - 0.03), (0.264, x + 0.03), (0.25, x + 0.04)], CREAM, (0, 0, 0.49), sides=16)
    turned(m, [(0.12, 0.7), (0.12, 0.79), (0.1, 0.81), (0, 0.815)], body, (0, 0, 0), 'z', 12)
    turned(m, [(0.132, 0.76), (0.138, 0.775), (0.132, 0.79)], BRASS, (0, 0, 0), 'z', 12)
    turned(m, [(0.03, 0.81), (0.03, 0.85), (0.055, 0.855), (0.055, 0.885), (0, 0.885)], BRASS, (0, 0, 0), 'z', 8)
    for y in (-0.25, 0.25):  # a clay water drop
        m.ball((0, y, 0.45), (0.062, 0.02, 0.062), CREAM, 3)
        m.prism([(-0.052, 0.48), (0.052, 0.48), (0, 0.585)], 0.034, CREAM, at=(0, y * 0.99, 0), bevel=0.006)


def purple(m):
    body, pale = '#8b4fce', '#fff1d2'
    frame(m)
    bogies(m, (-0.31, 0.31))
    m.box((0, 0, 0.25), (1.02, 0.48, 0.1), body, 0.025, segments=3)
    m.box((0, 0, 0.44), (0.88, 0.38, 0.34), '#54307f', 0.01)
    for y in (-0.215, 0.215):
        for i in range(8):
            m.cyl((-0.385 + i * 0.11, y, 0.44), 0.016, 0.34, BRASS, sides=10, bevel=0)
    for x in (-0.46, 0.46):
        m.box((x, 0, 0.44), (0.08, 0.47, 0.34), body, 0.02)
    m.box((0, 0, 0.625), (1.04, 0.5, 0.07), body, 0.025, segments=3)
    for y in (-0.255, 0.255):
        for i in range(8):
            m.ball((-0.455 + i * 0.13, y, 0.6), (0.05, 0.018, 0.05), BRASS, 2)
    # The striped tent.
    slices = 16
    for i in range(slices):
        a, b = i * math.tau / slices, (i + 1) * math.tau / slices
        rings = [(1.0, 0.66), (0.72, 0.75), (0.42, 0.87), (0.16, 1.02), (0, 1.09)]
        mesh = trains.bmesh.new()
        for (r1, z1), (r2, z2) in zip(rings, rings[1:]):
            points = [(r1, a, z1), (r1, b, z1), (r2, b, z2), (r2, a, z2)] if r2 else [(r1, a, z1), (r1, b, z1), (0, 0, z2)]
            mesh.faces.new([mesh.verts.new((r * math.cos(t) * 0.46, r * math.sin(t) * 0.23, z)) for r, t, z in points])
        m.mesh(mesh, pale if i % 2 else body)
    m.cyl((0, 0, 1.12), 0.01, 0.16, BRASS, sides=8, bevel=0)
    m.prism([(0, 1.12), (0.15, 1.16), (0, 1.2)], 0.012, '#f3c92c', bevel=0)


def black(m):
    tray(m, '#4b474d', BRASS)
    m.ball((0, 0, 0.42), (0.42, 0.16, 0.16), SOOT, 3)
    dice = random.Random(12)
    for ring, count, up in ((1.0, 15, 0.46), (0.68, 10, 0.55), (0.34, 6, 0.63), (0, 1, 0.68)):
        for i in range(count):
            a = (i + dice.uniform(-0.2, 0.2)) * math.tau / count
            size = dice.uniform(0.085, 0.115)
            m.ball((math.cos(a) * ring * 0.37, math.sin(a) * ring * 0.135, up), (size, size * 0.85, size * 0.8),
                   dice.choice(('#5d5860', '#4a464d', '#3a373d', '#6a656d')), 1, rot=[dice.uniform(0, 180) for _ in range(3)])
            for face in m.parts['clay'][-1].polygons:
                face.use_smooth = False


def white(m):
    snow, coal = '#fdfaf2', SOOT
    tray(m, '#f6efdf', '#8fc3dd', 0.22)
    m.ball((0, 0, 0.37), (0.43, 0.17, 0.09), snow, 4)
    # The snowman rides along.
    m.ball((0.02, 0, 0.53), (0.19, 0.18, 0.175), snow, 4)
    m.ball((0.02, 0, 0.77), (0.135, 0.13, 0.125), snow, 4)
    turned(m, [(0.09, 0.645), (0.135, 0.65), (0.14, 0.675), (0.12, 0.695), (0.09, 0.7)], '#d8402f', (0.02, 0, 0), 'z', 10)
    turned(m, [(0, 0.862), (0.155, 0.865), (0.155, 0.885), (0.098, 0.89), (0.092, 1.02), (0.08, 1.03), (0, 1.03)], coal, (0.02, 0, 0), 'z', 10)
    turned(m, [(0.098, 0.892), (0.101, 0.9), (0.1, 0.925), (0.096, 0.93)], '#d8402f', (0.02, 0, 0), 'z', 10)
    # The face looks at the camera, which stands to the front right of the wagon.
    look = math.radians(-52)
    def on_face(side, up, colour, size):
        a = look + side
        m.ball((0.02 + math.cos(a) * 0.132, math.sin(a) * 0.127, 0.775 + up), size, colour, 2)
    on_face(-0.36, 0.035, coal, 0.017)
    on_face(0.36, 0.035, coal, 0.017)
    m.cyl((0.02 + math.cos(look) * 0.19, math.sin(look) * 0.185, 0.77), 0.024, 0.13, '#ee8a26', top=0.004, sides=12, bevel=0, rot=(0, 90, math.degrees(look)))
    for z in (0.5, 0.57):
        m.ball((0.02 + math.cos(look) * 0.187, math.sin(look) * 0.178, z), 0.018, coal, 2)
    for x, y, size, turn in ((-0.31, -0.02, 0.17, 20), (0.33, 0.02, 0.15, -14)):
        m.box((x, y, 0.47), (size, size, size), '#bfe3f0', 0.02, rot=(8, -6, turn), segments=3)


def wild(m):
    trains.loco(m)
    for i, colour in enumerate(RAINBOW):
        x = -0.115 + i * 0.068
        turned(m, [(0.212, x - 0.034), (0.228, x - 0.026), (0.228, x + 0.026), (0.212, x + 0.034)], colour, (0, 0, 0.42), sides=16)


# The stage of a card.

def rails(m, length=9):
    """A long, plain Track."""
    m.box((0, 0, 0.02), (length, 0.64, 0.06), BALLAST, 0.03)
    n = round(length / 0.2)
    for i in range(n):
        m.box((-length / 2 + (i + 0.5) * 0.2, 0, 0.07), (0.1, 0.56, 0.05), SLEEPER, 0.015, rot=(0, 0, (i * 7) % 5 - 2))
    for y in (-0.19, 0.19):
        m.box((0, y, 0.115), (length, 0.035, 0.05), '#cfd3d5', 0.01)


def card(name, build, sky, ground, hills, glow):
    """`glow` is the pale round sun behind the wagon."""
    clay.reset()
    put(rails, turn=-38)
    put(build, (0, 0, 0.14), -38, tint='#f4b92a', scale=1.0)

    def land(m):
        m.box((0, 0, -0.05), (16, 6.4, 0.1), ground, 0)
        m.box((0, 3.4, 2), (24, 0.1, 14), sky, 0)
        # Low clay hills, one behind the other.
        for x, y, w, h, colour in ((-1.15, 2.3, 1.15, 0.5, hills[0]), (1.25, 2.4, 1.2, 0.62, hills[0]), (0.45, 1.9, 1.1, 0.24, hills[1]), (-1.0, 1.7, 0.8, 0.22, hills[1])):
            m.ball((x, y, -0.02), (w, 0.4, h), colour, 5)
    put(land)
    if glow:
        put(lambda m: m.cyl((0.03, 3.05, 0.16), 0.84, 0.1, glow, sides=96, bevel=0.03, rot=(90, 0, 0)))
    else:
        def bow(m):
            for i, colour in enumerate(RAINBOW):
                r = 0.98 - i * 0.105
                turned(m, [(r - 0.125, -0.04), (r - 0.1, 0.05), (r - 0.012, 0.05), (r, 0.03), (r, -0.04)], colour, (0.03, 3.0, 0.14), 'y', 40, True)
        put(bow)
    light((-2.6, -3.2, 4.2), (0, 0, 0.4), 185, 1.4, (1.0, 0.93, 0.82))
    light((3.4, -1.5, 2.2), (0, 0, 0.4), 32, 2.5, (0.82, 0.9, 1.0))
    light((-0.5, 0.2, 3.6), (0, 3, 0.9), 34, 2, (1, 0.97, 0.92))
    shoot(os.path.join(PUBLIC, 'cards', name + '.webp'), (240, 336), (0, -5.2, 1.62), (0.0, 0, 0.64), lens=98, fill=0.6)


CARDS = {
    #         wagon   sky        ground     hills                    sun
    'red': (red, '#cf4636', '#a93629', ('#b93c2e', '#b23a2d'), '#e8806c'),
    'orange': (orange, '#e98a33', '#c56a1d', ('#d87a26', '#cf7222'), '#f8bd74'),
    'yellow': (yellow, '#e6bd34', '#c4971c', ('#d8ab27', '#cfa222'), '#f8e08c'),
    'green': (green, '#4ca25a', '#2f7a3d', ('#3d8f4b', '#378645'), '#9bd08c'),
    'blue': (blue, '#3f70cb', '#28509d', ('#3361b6', '#2e59aa'), '#8fb4ee'),
    'purple': (purple, '#8d5cc5', '#643a97', ('#7a4bb0', '#7043a5'), '#c4a0e8'),
    'black': (black, '#49454b', '#2c292e', ('#3b373d', '#353237'), '#8d868e'),
    'white': (white, '#efe8d9', '#ddd3bf', ('#fbf7ee', '#f5efe2'), '#cfe3ea'),
    'wild': (wild, '#f6e3bb', '#dcb878', ('#ecd09a', '#e6c68a'), None),
}


# The other pictures.

def wall(m, colour, z=0.0):
    """A flat clay wall behind a picture, seen straight from the front."""
    m.box((0, 0.5, z), (14, 0.1, 14), colour, 0)


def flat_light(power=1.0):
    light((-3.5, -5, 5), (0, 0, 0), 420 * power, 1.6, (1.0, 0.93, 0.82))
    light((4, -5, -1), (0, 0, 0), 90 * power, 3, (0.85, 0.92, 1.0))


def rounded(m, width, height, radius, depth, colour, y, bevel=0.03):
    points = []
    for cx, cz, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(9):
            a = math.radians(start + i * 90 / 8)
            points.append((cx * (width / 2 - radius) + math.cos(a) * radius, cz * (height / 2 - radius) + math.sin(a) * radius))
    m.prism(points, depth, colour, at=(0, y, 0), bevel=bevel)


def picture_back():
    """The back of a Train card: a clay medallion with an engine."""
    clay.reset()

    def board(m):
        wall(m, '#7c3f2b')
        rounded(m, 2.2, 3.16, 0.2, 0.16, BRASS, 0.42)
        rounded(m, 2.08, 3.04, 0.15, 0.2, '#a4543a', 0.4)
        # Diamonds pressed into the clay.
        for i in range(-4, 5):
            for k in range(-6, 7):
                if (i + k) % 2 == 0 and math.hypot(i * 0.235, k * 0.235) > 0.93 and abs(i) < 5:
                    m.box((i * 0.235, 0.31, k * 0.235), (0.13, 0.06, 0.13), '#bd6a4b', 0.02, rot=(0, 45, 0))
        for r, y, colour in ((0.87, 0.3, BRASS), (0.79, 0.26, '#f8e3b6')):
            m.cyl((0, y, 0), r, 0.16, colour, sides=96, bevel=0.03, rot=(90, 0, 0))
        m.box((0, 0.1, -0.44), (1.24, 0.3, 0.05), SLEEPER, 0.015)
    put(board)
    put(trains.loco, (0, -0.15, -0.415), 0, tint='#1d8f8b', scale=1.12)
    flat_light(0.8)
    shoot(os.path.join(PUBLIC, 'cards', 'back.webp'), (240, 336), (0, -9, 0.9), (0, 0, 0), ortho=3.36, fill=0.65)


def picture_ticket():
    """The paper of a Destination ticket: scenery along the edges, and a light, calm middle for the words."""
    clay.reset()

    def scene(m):
        wall(m, '#fbf0d6')
        for x, z, w, h, colour in ((-1.9, -1.62, 1.5, 0.75, '#dfe2b4'), (1.9, -1.62, 1.6, 0.85, '#dfe2b4'), (-2.6, -1.7, 1.0, 0.62, '#c6d396'), (2.7, -1.7, 1.0, 0.66, '#c6d396')):
            m.ball((x, 0.4, z), (w, 0.16, h), colour, 5)
        for x, z, size in ((-2.05, 1.18, 0.2), (2.0, 1.22, 0.22)):
            for dx, dz, r in ((-1, 0, 0.8), (0, 0.25, 1.1), (1.05, 0, 0.75)):
                m.ball((x + dx * size, 0.42, z + dz * size), (r * size, 0.07, r * size * 0.8), '#fffaf0', 4)
        m.box((0, 0.1, -1.3), (6, 0.3, 0.035), '#c79a6b', 0.01)
    put(scene)
    for x, size in ((-2.2, 0.3), (-1.93, 0.22), (2.28, 0.28)):
        def pine(m, size=size):
            m.cyl((0, 0, size * 0.2), size * 0.12, size * 0.5, WOOD, sides=12, bevel=0)
            for k in range(3):
                m.cyl((0, 0, size * (0.6 + k * 0.42)), size * (0.52 - k * 0.12), size * 0.62, '#8db873', top=size * 0.06, sides=24, bevel=0.01)
        put(pine, (x, 0.1, -1.28))
    for i, (build, tint) in enumerate(((trains.caboose, '#d8604a'), (trains.coach, '#d8604a'), (trains.loco, '#d8604a'))):
        put(build, (0.72 + i * 0.4, 0.05, -1.28), 0, tint=tint, scale=0.38)
    flat_light(0.62)
    shoot(os.path.join(PUBLIC, 'cards', 'ticket.webp'), (240, 144), (0, -9, 0.6), (0, 0, 0), ortho=4.8, fill=0.75)


def picture_icon():
    clay.reset()
    put(rails, turn=-38)
    put(trains.loco, (0, 0, 0.14), -38, tint='#12a09a')

    def land(m):
        m.box((0, 0, -0.05), (16, 6.4, 0.1), '#e08a34', 0)
        m.box((0, 3.4, 2), (24, 0.1, 14), '#f3a544', 0)
        m.cyl((0.03, 3.05, 0.3), 0.98, 0.1, '#fde3a4', sides=96, bevel=0.03, rot=(90, 0, 0))
    put(land)
    light((-2.6, -3.2, 4.2), (0, 0, 0.4), 185, 1.4, (1.0, 0.93, 0.82))
    light((3.4, -1.5, 2.2), (0, 0, 0.4), 32, 2.5, (0.82, 0.9, 1.0))
    light((-0.5, 0.2, 3.6), (0, 3, 0.9), 34, 2, (1, 0.97, 0.92))
    shoot(os.path.join(PUBLIC, 'icon.png'), (192, 192), (0, -5.2, 1.62), (0.03, 0, 0.55), lens=138, fill=0.6)
    icon = os.path.join(PUBLIC, 'icon.png')
    if shutil.which('magick'):  # fewer colours make the file a third of the size
        subprocess.run(['magick', icon, '-colors', '160', 'PNG8:' + icon], check=True)


def picture_social():
    """The link preview: three Players' trains race through the clay country."""
    import cities
    import landmarks
    import nature
    clay.reset()
    centre = Vector((-1.5, 11.5, 0))

    def on_arc(radius, along):
        a = -math.pi / 2 + along / radius
        return centre + Vector((math.cos(a) * radius, math.sin(a) * radius, 0)), math.degrees(a) + 90
    train = (trains.loco, trains.coach, trains.freight, trains.caboose)
    lanes = ((12.6, 3.1, '#0f9d9a', (0, 1, 2, 1, 3)), (11.35, 1.9, '#e0569b', (0, 2, 1, 1, 3)), (10.1, 3.2, '#8cc63f', (0, 1, 2, 2, 3)))
    for (radius, lead, colour, wagons), route in zip(lanes, ('#f2cc1f', '#2663cf', '#d62822')):
        for i in range(-9, 9):
            at, turn = on_arc(radius, lead + i * 1.1)
            put(trains.track, at, turn, tint=route)
        for i, kind in enumerate(wagons):
            at, turn = on_arc(radius, lead - i * 1.1)
            put(train[kind], at + Vector((0, 0, 0.14)), turn, tint=colour)

    def land(m):
        m.box((0, 8, -0.05), (70, 50, 0.1), '#a9c66c', 0)
        for x, y, w, h, colour in ((-9, 13, 6, 1.6, '#93b95f'), (1, 15, 7, 1.5, '#9cc065'), (10, 14, 6, 1.9, '#8bb35b'), (-3, 19, 9, 2.7, '#86ad63'), (13, 20, 9, 3.0, '#7ea562')):
            m.ball((x, y, -0.05), (w, 2.4, h), colour, 5)
    put(land)
    put(nature.mountain, (-5.5, 11.5, 0), 20, scale=2.0)
    put(nature.mountain_small, (-2.4, 12.2, 0), -30, scale=2.0)
    put(nature.mountain, (5.6, 13.2, 0), 80, scale=2.3)
    put(cities.station_grand, (2.6, 5.4, 0), 12, scale=1.7)
    put(cities.house, (4.5, 4.4, 0), 15, scale=1.5)
    put(cities.townhouse, (0.0, 5.2, 0), 10, scale=1.5)
    put(nature.barn, (-5.0, 5.4, 0), 25, scale=1.5)
    put(landmarks.balloon, (-7.4, 5.8, 2.15), 0, scale=1.15)
    put(nature.cloud, (3.5, 24, 6.4), 0, scale=3)
    for x, y, size in ((-1.6, -2.35, 1.0), (4.0, -3.0, 0.9), (-3.9, -1.9, 1.2), (2.5, -2.6, 0.7)):
        put(nature.bush, (x, y, 0), x * 50, tint='#5fa650', scale=size)
    dice = random.Random(3)
    greens = ('#4f9a58', '#6fae52', '#3f8a5a', '#8ab84f')
    for _ in range(150):
        x, y = dice.uniform(-12, 12), dice.uniform(-4.5, 12)
        ring = math.hypot(x - centre.x, y - centre.y)
        if (ring > 9.2 and y < 9) or (-6.5 < x < 5.6 and 2.6 < y < 7.4):
            continue
        put(dice.choice((nature.tree, nature.pine, nature.tree_tall)), (x, y, 0), dice.uniform(0, 360), tint=dice.choice(greens), scale=dice.uniform(1.1, 1.6))
    sky = bpy.data.materials.new('sky')
    sky.use_nodes = True
    shader = sky.node_tree.nodes['Principled BSDF']
    shader.inputs['Emission Color'].default_value = clay.rgb('#a9dbe6')
    shader.inputs['Emission Strength'].default_value = 1
    shader.inputs['Base Color'].default_value = (0, 0, 0, 1)
    bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 34, 0), rotation=(math.radians(90), 0, 0))
    bpy.context.object.data.materials.append(sky)
    light((-9, -7, 11), (0, 2, 0), 1750, 1.6, (1.0, 0.92, 0.78))
    light((10, -4, 7), (0, 2, 0), 160, 6, (0.82, 0.9, 1.0))
    light((0, 8, 14), (0, 15, 0), 650, 6, (1.0, 0.95, 0.85))
    shoot(os.path.join(PUBLIC, 'social.jpg'), (1200, 630), (5.6, -7.0, 2.7), (0.75, 0.7, 0.98), lens=47, limit=120, sky='#cfe6ee', fill=0.55)


def main():
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    extra = {k: v for k, v in globals().items() if k.startswith('picture_')}
    for name in names or [*CARDS, *(k[8:] for k in extra)]:
        if name in CARDS:
            card(name, *CARDS[name])
        else:
            extra['picture_' + name]()


if __name__ == '__main__':
    main()
