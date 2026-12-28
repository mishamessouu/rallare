"""The trains and the empty Track. The Player's trains are the stars: big clay toys in the Player colour.

    blender -b --factory-startup -P art/trains.py -- --preview /tmp/preview [loco coach freight caboose track]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

import clay  # noqa: E402
import sculpt  # noqa: E402,F401  (makes the colours come out as written)
from clay import main  # noqa: E402

FINE = 1
"""How round the round shapes are. The Board needs 1; the card pictures use 3."""


CREAM = '#fdeccb'
BRASS = '#f2b632'
IRON = '#46393c'
TYRE = '#55413c'
SOOT = '#211a1c'
WOOD = '#a8683a'
PALE = '#f3cf96'
GLOW = '#ffd866'
SLEEPER = '#8a5936'
BALLAST = '#d2b88f'
STEEL = '#c9ced1'


def turned(m, profile, colour, at, axis='x', sides=16, flip=False, light=None, cap=False):
    """A shape turned on a lathe. `profile` is (radius, distance along the axis); a radius of 0 closes it.
    `light` is a simpler profile for the light model. `cap` closes the far end with one flat face."""
    profile = light if clay.LIGHT and light else profile
    sides = sides * 5 // 8 if clay.LIGHT else sides * FINE
    bm = bmesh.new()
    rings = []
    for radius, along in profile:
        if radius == 0:
            rings.append([bm.verts.new((0, 0, along))] * sides)
        else:
            rings.append([bm.verts.new((radius * math.cos(i * math.tau / sides), radius * math.sin(i * math.tau / sides), along))
                          for i in range(sides)])
    for low, high in zip(rings, rings[1:]):
        for i in range(sides):
            k = (i + 1) % sides
            corners = list(dict.fromkeys((low[i], low[k], high[k], high[i])))
            bm.faces.new(corners)
    if cap:
        bm.faces.new(rings[-1])
    turn = {'x': (0, 90, 0), 'y': (90 if flip else -90, 0, 0), 'z': (0, 0, 0)}[axis]
    return m.mesh(bm, colour, at=at, rot=turn)


def wheel(m, x, y, radius, hub=CREAM):
    """A fat wheel with a pale face, so it reads as a wheel from far away. Its back is open: nobody sees it."""
    r = radius
    flip = y < 0
    if clay.LIGHT:
        turned(m, [(r, -0.045), (r, 0.045)], TYRE, (x, y, r), 'y', 13, flip, cap=True)
        m.cyl((x, y + (-0.045 if flip else 0.045), r), r * 0.72, 0.02, hub, sides=6, rot=(90, 0, 0))
        return
    turned(m, [(r, -0.045), (r, 0.028), (r * 0.9, 0.045), (r * 0.66, 0.045)], TYRE, (x, y, r), 'y', 12, flip)
    turned(m, [(r * 0.68, 0.045), (r * 0.6, 0.06), (0, 0.06)], hub, (x, y, r), 'y', 10, flip)


def bogies(m, xs, radius=0.105):
    for x in xs:
        for y in (-0.19, 0.19):
            wheel(m, x, y, radius)


def frame(m, length=0.9):
    m.box((0, 0, 0.15), (length, 0.26, 0.08), IRON, 0, segments=1)
    if clay.LIGHT:
        return  # the buffers are one pixel
    for x in (-0.5, 0.5):
        m.cyl((x, 0, 0.16), 0.035, 0.04, BRASS, sides=8, bevel=0, rot=(0, 90, 0))


def arch_roof(m, x, z, length, width, height, colour, bevel=0.022, base=0.045):
    """A thick, softly curved roof that runs along X."""
    n = 4 if clay.LIGHT else 6 * FINE
    half = width / 2
    curve = [(-half * math.cos(math.pi * i / n), base + (height - base) * math.sin(math.pi * i / n)) for i in range(n + 1)]
    return m.prism([(-half, 0), *curve, (half, 0)], length, colour, at=(x, 0, z), rot=(0, 0, 90), bevel=bevel)


def loco(m):
    m.box((-0.02, 0, 0.18), (0.88, 0.28, 0.1), IRON, 0, segments=1)
    for y in (-0.2, 0.2):
        wheel(m, -0.29, y, 0.155)
        wheel(m, 0.02, y, 0.155)
        wheel(m, 0.31, y, 0.105)
        m.box((-0.135, y * 1.33, 0.15), (0.36, 0.02, 0.05), BRASS, 0, segments=1)
    # The boiler: fat and round, with a brass band.
    turned(m, [(0.212, -0.16), (0.212, 0.31)], 'tint', (0, 0, 0.42), sides=16)
    turned(m, [(0.21, 0.12), (0.224, 0.125), (0.224, 0.165), (0.21, 0.17)], BRASS, (0, 0, 0.42), sides=16, light=[(0.226, 0.115), (0.226, 0.175)])
    turned(m, [(0.21, 0.295), (0.226, 0.3), (0.226, 0.405), (0.195, 0.437), (0.145, 0.437)], IRON, (0, 0, 0.42), sides=16, light=[(0.228, 0.29), (0.228, 0.41), (0.145, 0.437)])
    turned(m, [(0.15, 0.43), (0.135, 0.455), (0, 0.46)], CREAM, (0, 0, 0.42), sides=16 if clay.LIGHT else 12, light=[(0.15, 0.44), (0, 0.46)])
    turned(m, [(0.05, 0.45), (0.04, 0.485), (0, 0.49)], BRASS, (0, 0, 0.42), sides=6, light=[(0.055, 0.45), (0, 0.5)])
    # The funnel is the silhouette.
    turned(m, [(0.085, 0.58), (0.075, 0.68), (0.095, 0.73), (0.155, 0.835)], IRON, (0.33, 0, 0), 'z', 13 if clay.LIGHT else 12, light=[(0.08, 0.58), (0.085, 0.7), (0.162, 0.835)])
    turned(m, [(0.155, 0.83), (0.172, 0.84), (0.172, 0.875), (0.155, 0.89), (0.115, 0.89)], BRASS, (0.33, 0, 0), 'z', 13 if clay.LIGHT else 12, light=[(0.162, 0.83), (0.175, 0.88), (0.115, 0.89)])
    turned(m, [(0.118, 0.888), (0, 0.86)], SOOT, (0.33, 0, 0), 'z', 13 if clay.LIGHT else 12)
    # The dome.
    turned(m, [(0.115, 0.58), (0.098, 0.68), (0.068, 0.735), (0, 0.755)], BRASS, (0.05, 0, 0), 'z', 10, light=[(0.108, 0.6), (0.08, 0.72), (0, 0.76)])
    # The cab.
    m.box((-0.3, 0, 0.44), (0.33, 0.43, 0.46), 'tint', 0.03, segments=FINE)
    for y in (-0.216, 0.216):
        m.box((-0.3, y, 0.52), (0.19, 0.03, 0.18), GLOW, 0, segments=1)
    arch_roof(m, -0.31, 0.655, 0.42, 0.5, 0.145, CREAM)
    # The cowcatcher.
    m.prism([(0.38, 0.04), (0.52, 0.04), (0.44, 0.24), (0.38, 0.24)], 0.38, 'tint', bevel=0.012)


def coach(m):
    frame(m)
    bogies(m, (-0.33, 0.33))
    m.box((0, 0, 0.4), (0.98, 0.43, 0.44), 'tint', 0.035, segments=FINE)
    for y in (-0.216, 0.216):
        for x in (-0.33, -0.11, 0.11, 0.33):
            m.box((x, y, 0.46), (0.14, 0.025, 0.17), GLOW, 0, segments=1)
        m.box((0, y, 0.275), (0.93, 0.02, 0.05), CREAM, 0, segments=1)
    # The roof is in the Player colour too: from above it is most of what you see. The shade keeps its two steps apart.
    roof = arch_roof(m, 0, 0.6, 1.02, 0.48, 0.12, 'tint')
    sculpt.paint(roof, lambda _co, _normal, old: tuple(c * 0.68 for c in old))
    m.box((0, 0, 0.73), (0.76, 0.21, 0.1), 'tint', 0.03, segments=FINE)


def freight(m):
    frame(m)
    bogies(m, (-0.31, 0.31))
    m.box((0, 0, 0.23), (1.0, 0.44, 0.09), 'tint', 0, segments=1)
    for y in (-0.205, 0.205):
        m.box((0, y, 0.36), (1.0, 0.075, 0.27), 'tint', 0.02, segments=FINE)
        for x in (-0.3, 0, 0.3):
            m.box((x, y * 1.18, 0.36), (0.065, 0.03, 0.24), CREAM, 0, segments=1)
    for x in (-0.465, 0.465):
        m.box((x, 0, 0.38), (0.075, 0.46, 0.33), 'tint', 0.02, segments=FINE)
    # A load of logs with pale ends.
    for y, z, half, turn in ((-0.09, 0.42, 0.4, 1), (0.09, 0.42, 0.38, -1), (0, 0.57, 0.38, 2)):
        m.cyl((0, y, z), 0.105, half * 2, WOOD, sides=10 * FINE, bevel=0, rot=(0, 90, turn))
        for end in (-1, 1) if z > 0.5 or not clay.LIGHT else ():
            m.cyl((end * half, y, z), 0.08, 0.02, PALE, sides=8 * FINE, bevel=0, rot=(0, 90, 0))


def caboose(m):
    frame(m, 0.98)
    bogies(m, (-0.31, 0.31))
    m.box((0, 0, 0.225), (1.02, 0.44, 0.05), WOOD, 0, segments=1)
    m.box((0, 0, 0.42), (0.74, 0.42, 0.38), 'tint', 0.03, segments=FINE)
    for y in (-0.21, 0.21):
        for x in (-0.22, 0.22):
            m.box((x, y, 0.45), (0.17, 0.025, 0.17), GLOW, 0, segments=1)
    arch_roof(m, 0, 0.59, 1.0, 0.47, 0.105, 'tint')
    # The lookout on the roof.
    m.box((-0.04, 0, 0.72), (0.36, 0.34, 0.2), 'tint', 0.025, segments=FINE)
    m.box((-0.04, 0, 0.75), (0.22, 0.36, 0.1), GLOW, 0, segments=1)
    arch_roof(m, -0.04, 0.8, 0.44, 0.42, 0.095, CREAM)
    turned(m, [(0.045, 0.62), (0.045, 0.8), (0.06, 0.805), (0.06, 0.845), (0, 0.845)], IRON, (0.32, 0.07, 0), 'z', 8, light=[(0.05, 0.62), (0.06, 0.845), (0, 0.845)])
    for x in (-0.485, 0.485):
        m.box((x, 0, 0.4), (0.03, 0.4, 0.04), CREAM, 0, segments=1)
        for y in (-0.18, 0.18):
            m.box((x, y, 0.42), (0.04, 0.04, 0.36), CREAM, 0, segments=1)


def track(m):
    if clay.LIGHT:
        return light_track(m)
    m.box((0, 0, 0.025), (1.1, 0.62, 0.05), BALLAST, 0.02, segments=1)
    for i in range(5):
        m.box((-0.44 + i * 0.22, 0, 0.065), (0.085, 0.58, 0.06), SLEEPER, 0.014, rot=(0, 0, (2, -2, 1, -1, 2)[i]), segments=1)
    for i in range(4):
        m.box((-0.33 + i * 0.22, 0, 0.07), (0.15, 0.33, 0.08), 'tint', 0.014, segments=1)
    for y in (-0.2, 0.2):
        m.box((0, y, 0.11), (1.1, 0.04, 0.06), STEEL, 0, segments=1)


def light_track(m):
    """233 copies, 25 pixels long: only the faces that make a Track. Flat sleepers and a flat inlay."""
    def sheet(points, faces, colour):
        bm = bmesh.new()
        verts = [bm.verts.new(p) for p in points]
        for face in faces:
            bm.faces.new([verts[i] for i in face])
        mesh = m.mesh(bm, colour)
        centre = sum((Vector(p) for p in points), Vector()) / len(points)
        # Blender guesses which side of a loose sheet is out.
        for poly in mesh.polygons:
            if poly.normal.z < -0.01 or (abs(poly.normal.z) < 0.01 and poly.normal.dot(poly.center - centre) < 0):
                poly.flip()
        return mesh

    def block(x, y, wide, deep, low, high, colour, sides):
        """The top of a box, and its two long sides if `sides`."""
        a, b = wide / 2, deep / 2
        points = [(x + i * a, y + j * b, z) for z in (low, high) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        faces = [(4, 5, 6, 7)]
        faces += [(0, 1, 5, 4), (2, 3, 7, 6)] if sides else []
        sheet(points, faces, colour)
    block(0, 0, 1.1, 0.62, 0, 0.05, BALLAST, True)
    for i in range(5):
        block(-0.44 + i * 0.22, 0, 0.09, 0.57, 0, 0.08, SLEEPER, False)
    for i in range(4):
        block(-0.33 + i * 0.22, 0, 0.15, 0.33, 0.05, 0.1, 'tint', False)
    for y in (-0.2, 0.2):
        block(0, y, 1.1, 0.04, 0.08, 0.14, STEEL, True)


if __name__ == '__main__':
    main({'loco': loco, 'coach': coach, 'freight': freight, 'caboose': caboose, 'track': track})
