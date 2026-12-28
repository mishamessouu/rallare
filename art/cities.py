"""The Stations and the houses around them.

    blender -b --factory-startup -P art/cities.py -- --preview /tmp/preview station
"""
import math
import os
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clay  # noqa: E402
from clay import main  # noqa: E402
from sculpt import paint  # noqa: E402

CREAM, WHITE, STONE = '#f4e2bd', '#fbf4e2', '#c9b48d'
RED, BLUE, COPPER, TURQUOISE = '#d8452e', '#2b6fb8', '#3fa882', '#1fa39c'
GOLD, GLOW, DARK, WOOD = '#f2b233', '#ffd56b', '#43343a', '#9a6340'
ADOBE, ADOBE_LIGHT = '#d98a50', '#eaa869'


def knob(m, at, radius, colour):
    """A small ball."""
    if clay.LIGHT:
        return m.ball(at, radius, colour)
    m.lathe([(radius * math.sin(math.pi * i / 5), -radius * math.cos(math.pi * i / 5)) for i in range(6)], colour, at=at, sides=9)


def gable(m, at, length, width, height, colour, thick=0.05, turn=0):
    """A solid pitched roof. The ridge runs along X (turn it with `turn`). `at` is the middle of its underside."""
    w = width / 2
    m.prism([(-w, 0), (w, 0), (w, thick), (0, height), (-w, thick)], length, colour, at=at, rot=(0, 0, 90 + turn), bevel=0.022)


def front_gable(m, at, width, depth, height, roof, wall, thick=0.07):
    """A pitched roof with its open end, and the wall under it, to the south."""
    x, y, z = at
    w, over = width / 2, 0.05
    m.prism([(-w, 0), (w, 0), (0, height)], depth - 0.05, wall, at=(x, y, z), bevel=0)
    slope = height / w
    m.prism([(-w - over, -over * slope), (0, height), (w + over, -over * slope), (w + over, -over * slope + thick), (0, height + thick * 1.25), (-w - over, -over * slope + thick)],
            depth, roof, at=at, bevel=0.015)


def spire(m, at, width, height, colour, ball=GOLD):
    """A pointed four-sided roof with a ball on top. `at` is the middle of its underside."""
    x, y, z = at
    m.box((x, y, z + 0.02), (width, width, 0.05), colour, bevel=0.015, segments=1)
    m.cyl((x, y, z + 0.04 + height / 2), width * 0.68, height, colour, top=0.02, sides=4, bevel=0.018, rot=(0, 0, 45))
    if ball:
        knob(m, (x, y, z + 0.05 + height), 0.035, ball)


def clock(m, x, y, z, radius):
    """A clock face to the south."""
    thick = 0.03 if clay.LIGHT else 0.04
    m.cyl((x, y, z), radius, thick, DARK, sides=16, bevel=0, rot=(90, 0, 0))
    m.cyl((x, y - 0.012, z), radius * 0.8, thick, WHITE, sides=16, bevel=0, rot=(90, 0, 0))
    m.box((x, y - 0.035, z + radius * 0.28), (0.022, 0.01, radius * 0.6), DARK, bevel=0)
    m.box((x + radius * 0.22, y - 0.035, z), (radius * 0.5, 0.01, 0.022), DARK, bevel=0)


def window(m, x, y, z, w=0.09, h=0.13, colour=GLOW):
    m.box((x, y, z), (w, 0.03, h), colour, bevel=0)


def door(m, x, y, z, w, h, colour):
    """A round-topped door to the south, standing on z."""
    r = w / 2
    top = [(r * math.cos(a), h - r + r * math.sin(a)) for a in (math.pi * i / 6 for i in range(7))]
    m.prism([(-r, 0), (r, 0), *top], 0.03, colour, at=(x, y, z), bevel=0)


def station(m):
    m.cyl((0, 0, 0.035), 0.59, 0.07, STONE, sides=24, bevel=0.02)
    m.box((0, 0.08, 0.22), (0.86, 0.42, 0.34), CREAM, bevel=0.03, segments=1)
    gable(m, (0, 0.08, 0.37), 0.98, 0.62, 0.32, RED)
    m.box((-0.3, 0.16, 0.66), (0.1, 0.1, 0.2), WOOD, bevel=0.015, segments=1)
    m.box((0, -0.17, 0.4), (0.29, 0.27, 0.72), CREAM, bevel=0.03, segments=1)
    spire(m, (0, -0.17, 0.75), 0.38, 0.32, RED)
    clock(m, 0, -0.31, 0.61, 0.115)
    door(m, 0, -0.31, 0.07, 0.15, 0.24, WOOD)
    for x in (-0.31, 0.31):
        window(m, x, -0.135, 0.24, 0.14, 0.15)


def station_adobe(m):
    m.cyl((0, 0, 0.03), 0.59, 0.06, '#e3c48e', sides=24, bevel=0.02)
    m.box((0.02, 0.06, 0.22), (0.9, 0.5, 0.36), ADOBE, bevel=0.05)
    m.box((0.02, 0.06, 0.395), (0.76, 0.36, 0.05), TURQUOISE, bevel=0.015, segments=1)
    m.box((0.2, 0.13, 0.46), (0.42, 0.3, 0.26), ADOBE_LIGHT, bevel=0.05)
    m.box((0.2, 0.13, 0.585), (0.3, 0.18, 0.04), TURQUOISE, bevel=0.012, segments=1)
    for x in (0.02, 0.15, 0.28, 0.41):
        m.cyl((x, -0.21, 0.31), 0.026, 0.12, WOOD, sides=9, bevel=0, rot=(90, 0, 0))
    door(m, 0.15, -0.195, 0.06, 0.13, 0.2, TURQUOISE)
    window(m, 0.34, -0.19, 0.18, 0.08, 0.09)
    # The bell tower
    m.box((-0.24, -0.1, 0.32), (0.32, 0.32, 0.56), ADOBE_LIGHT, bevel=0.045)
    for x in (-0.36, -0.12):
        for y in (-0.22, 0.02):
            m.box((x, y, 0.68), (0.08, 0.08, 0.24), ADOBE_LIGHT, bevel=0.015, segments=1)
    m.lathe([(0.1, 0), (0.075, 0.05), (0.05, 0.12), (0, 0.15)], GOLD, at=(-0.24, -0.1, 0.61), sides=10)
    m.box((-0.24, -0.1, 0.81), (0.35, 0.35, 0.07), ADOBE, bevel=0.025, segments=1)
    m.lathe([(0.165, 0), (0.155, 0.07), (0.11, 0.14), (0.05, 0.18), (0, 0.19)], TURQUOISE, at=(-0.24, -0.1, 0.84), sides=14)
    knob(m, (-0.24, -0.1, 1.05), 0.032, GOLD)


def station_port(m):
    m.box((0, 0, 0.07), (0.96, 0.7, 0.07), WOOD, bevel=0.015, segments=1)
    for x in (-0.44, 0.44):
        for y in (-0.33, 0.33):
            m.cyl((x, y, 0.09), 0.045, 0.18, '#6e4530', sides=9, bevel=0.01)
    m.box((0, 0.08, 0.27), (0.78, 0.4, 0.36), WHITE, bevel=0.03, segments=1)
    gable(m, (0, 0.08, 0.42), 0.9, 0.58, 0.3, BLUE)
    m.box((0, -0.09, 0.3), (0.4, 0.32, 0.42), WHITE, bevel=0.025, segments=1)
    front_gable(m, (0, -0.08, 0.5), 0.42, 0.42, 0.24, BLUE, WHITE)
    # A lifebuoy where another Station has its clock
    n = 8 if clay.LIGHT else 16
    ring = m.tube([(0.115 * math.cos(a), -0.27, 0.46 + 0.115 * math.sin(a)) for a in (math.tau * i / n for i in range(n))], 0.042, WHITE, closed=True)
    m.paint(ring, lambda c: RED if int((math.atan2(c.z - 0.46, c.x) + math.tau) / (math.pi / 4)) % 2 else WHITE)
    door(m, 0, -0.255, 0.1, 0.15, 0.19, BLUE)
    for x in (-0.29, 0.29):
        window(m, x, -0.125, 0.29, 0.11, 0.13)
    m.cyl((0.37, -0.2, 0.52), 0.02, 0.86, WHITE, sides=9, bevel=0)
    m.prism([(0, 0.2), (0, 0), (0.17, 0.1)], 0.03, RED, at=(0.38, -0.2, 0.74), bevel=0)


def station_grand(m):
    m.cyl((0, 0, 0.03), 0.6, 0.06, STONE, sides=24, bevel=0.02)
    m.cyl((0, 0, 0.08), 0.54, 0.06, WHITE, sides=24, bevel=0.015)
    # The hall: a barrel roof with its big round window to the south
    arc = [(math.cos(math.pi * i / 10), math.sin(math.pi * i / 10)) for i in range(11)]
    m.box((0, 0.04, 0.26), (0.56, 0.68, 0.32), CREAM, bevel=0.02, segments=1)
    m.prism([(0.33 * x, 0.36 * z) for x, z in arc], 0.72, COPPER, at=(0, 0.06, 0.42), bevel=0.02)
    m.prism([(0.28 * x, 0.30 * z) for x, z in arc], 0.72, CREAM, at=(0, 0.03, 0.42), bevel=0)
    m.prism([(0.215 * x, 0.235 * z) for x, z in arc], 0.72, GLOW, at=(0, 0.015, 0.42), bevel=0)
    for x in (-0.09, 0, 0.09):
        m.box((x, -0.35, 0.52), (0.022, 0.02, 0.2), CREAM, bevel=0)
    for x in (-0.16, 0, 0.16):
        door(m, x, -0.305, 0.11, 0.1, 0.23, DARK)
    for x in (-0.39, 0.39):
        m.box((x, -0.12, 0.42), (0.23, 0.25, 0.66), CREAM, bevel=0.025, segments=1)
        spire(m, (x, -0.12, 0.74), 0.3, 0.28, COPPER)
        window(m, x, -0.245, 0.58, 0.08, 0.16, DARK)
        window(m, x, -0.245, 0.28, 0.08, 0.16, GLOW)
    m.lathe([(0.1, 0), (0.1, 0.09), (0.125, 0.09), (0.11, 0.17), (0.05, 0.23), (0, 0.25)], GOLD, at=(0, 0.08, 0.76), sides=12)


def house(m):
    m.box((0, 0, 0.13), (0.36, 0.34, 0.26), CREAM, bevel=0.02, segments=1)
    front_gable(m, (0, 0, 0.25), 0.36, 0.44, 0.2, '#a9502f', CREAM)
    m.box((0.12, 0.08, 0.42), (0.075, 0.075, 0.18), WOOD, bevel=0)
    m.box((-0.07, -0.17, 0.09), (0.1, 0.03, 0.18), '#3f7f86', bevel=0)
    window(m, 0.08, -0.17, 0.14, 0.1, 0.1)
    window(m, 0, -0.195, 0.3, 0.08, 0.08)


def townhouse(m):
    row = ((-0.21, 0.46, '#e08a6a', '#8c4a3c'), (0, 0.58, '#f3d58d', '#3f7f86'), (0.21, 0.42, '#9fc3b2', '#8c4a3c'))
    for x, h, wall, roof in row:
        m.box((x, 0, h / 2), (0.205, 0.32, h), wall, bevel=0.018, segments=1)
        front_gable(m, (x, 0, h - 0.01), 0.18, 0.35, 0.13, roof, wall, thick=0.05)
        for z in (h - 0.1, h - 0.26):
            window(m, x, -0.155, z, 0.09, 0.085)
        m.box((x, -0.155, 0.06), (0.07, 0.03, 0.12), DARK, bevel=0)


def adobe_house(m):
    m.box((0, 0, 0.13), (0.54, 0.4, 0.26), ADOBE, bevel=0.045)
    m.box((0, 0, 0.255), (0.42, 0.28, 0.03), '#b96a3b', bevel=0)
    m.box((0.09, 0.05, 0.34), (0.3, 0.26, 0.22), ADOBE_LIGHT, bevel=0.04)
    m.box((0.09, 0.05, 0.445), (0.2, 0.16, 0.03), '#b96a3b', bevel=0)
    m.box((-0.1, -0.2, 0.09), (0.1, 0.03, 0.17), TURQUOISE, bevel=0)
    window(m, 0.11, -0.2, 0.14, 0.08, 0.08, DARK)
    for x in (-0.18, -0.02, 0.14):
        m.box((x, -0.21, 0.215), (0.035, 0.08, 0.035), WOOD, bevel=0)


def tower(m):
    m.box((0, 0, 0.06), (0.46, 0.42, 0.12), STONE, bevel=0.02, segments=1)
    m.box((0, 0, 0.42), (0.36, 0.32, 0.72), '#7fa3b8', bevel=0.022, segments=1)
    m.box((0, 0, 0.84), (0.25, 0.22, 0.2), '#7fa3b8', bevel=0.02, segments=1)
    m.box((0, 0, 0.785), (0.39, 0.35, 0.04), CREAM, bevel=0.01, segments=1)
    m.box((0, 0, 0.95), (0.28, 0.25, 0.04), CREAM, bevel=0.01, segments=1)
    for z in (0.22, 0.38, 0.54, 0.7):
        for x in (-0.1, 0, 0.1):
            window(m, x, -0.155, z, 0.065, 0.1, GLOW if (z * 100 + x * 10) % 3 > 1 else '#34506b')
    m.cyl((0, 0, 1.04), 0.018, 0.18, RED, sides=9, bevel=0)


def warehouse(m):
    m.box((0, 0, 0.14), (0.62, 0.42, 0.28), '#b5573d', bevel=0.02, segments=1)
    for x in (-0.205, 0, 0.205):
        m.prism([(-0.105, 0), (0.105, 0), (0.105, 0.05), (-0.085, 0.17), (-0.105, 0.17)], 0.45, '#6d8791', at=(x, 0, 0.27), bevel=0.01)
    m.box((-0.12, -0.21, 0.1), (0.2, 0.03, 0.19), CREAM, bevel=0)
    window(m, 0.16, -0.21, 0.14, 0.16, 0.09)
    m.cyl((0.24, 0.13, 0.36), 0.045, 0.42, '#8c4a3c', top=0.036, sides=9, bevel=0.01)


BUILDERS = {
    'station': station, 'station-adobe': station_adobe, 'station-port': station_port, 'station-grand': station_grand,
    'house': house, 'townhouse': townhouse, 'adobe-house': adobe_house, 'tower': tower, 'warehouse': warehouse,
}


def shaded(build, height):
    """The model with soft shade near the ground, and without the undersides, which nobody can see."""
    def shade(co, _normal, old):
        # A few steps of shade pack smaller than a smooth run, and look the same
        return tuple(c * (0.78 + 0.055 * round(4 * min(1, max(0, co.z / height)))) for c in old)

    def run(m):
        build(m)
        if clay.LIGHT:
            return  # light.py takes away what nobody sees and bakes real shade
        for mesh in m.parts['clay']:
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context='FACES')
            bm.to_mesh(mesh)
            bm.free()
            paint(mesh, shade)
    return run


if __name__ == '__main__':
    main({name: shaded(build, 0.3) for name, build in BUILDERS.items()})
