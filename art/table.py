"""What lies on the wooden table around the board. Bigger than the board's own pieces."""
import math
import os
import random
import sys

import bmesh
from mathutils import Matrix, Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import clay  # noqa: E402
from clay import main, rgb  # noqa: E402
from sculpt import blend, lathe, paint, settle, tube  # noqa: E402

BRASS, BRASS_LIGHT, BRASS_DARK = '#d9a441', '#f0c665', '#a87428'
STEEL, STEEL_DARK = '#aab4ba', '#6f7a82'
CREAM = '#fff3da'


def mark(m, at, size, colour, rot=(0, 0, 0)):
    """A flat painted mark: one square, far lighter than a box."""
    bm = bmesh.new()
    w, h = size[0] / 2, size[1] / 2
    bm.faces.new([bm.verts.new((x, y, 0)) for x, y in ((-w, -h), (w, -h), (w, h), (-w, h))])
    mesh = m.mesh(bm, colour, at=at, rot=rot)
    # `mesh` may turn a lone face over. Paint must look out of its own top side.
    up = m.place((0, 0, 0), rot) @ Vector((0, 0, 1))
    if mesh.polygons[0].normal.dot(up) < 0:
        mesh.flip_normals()
    return mesh


def mug(m):
    """An enamel mug of coffee on a cork coaster."""
    x = -0.4
    lathe(m, [(0, 0), (1.72, 0), (1.8, 0.07), (1.76, 0.16), (0, 0.17)], '#c99a62', sides=28, at=(x, 0, 0))
    lathe(m, [(0, 0.17), (1.22, 0.17), (1.34, 0.28), (1.4, 0.6), (1.42, 2.35)], '#2f7f8c', sides=28, at=(x, 0, 0))
    lathe(m, [(1.42, 2.35), (1.5, 2.42), (1.5, 2.5), (1.42, 2.56), (1.33, 2.5), (1.29, 2.05)], CREAM, sides=28, at=(x, 0, 0))
    coffee = lathe(m, [(1.31, 2.1), (1.12, 2.12), (0.75, 2.12), (0.4, 2.12), (0, 2.12)], '#5a2f19', sides=28, at=(x, 0, 0))

    def crema(co, _normal, old):
        r = math.hypot(co.x - x, co.y)
        return rgb('#a8683a') if r > 1.2 else old
    paint(coffee, crema)
    tube(m, [(0.9, 0, 2.0), (1.35, 0, 2.08), (1.72, 0, 1.85), (1.84, 0, 1.4), (1.68, 0, 0.95), (1.3, 0, 0.7), (0.9, 0, 0.72)],
         [0.2, 0.19, 0.19, 0.19, 0.19, 0.18, 0.18], '#2f7f8c', sides=8)
    # A star of cream paint on the side the players see.
    star = []
    for i in range(10):
        a, r = math.pi / 2 + i * math.pi / 5, 0.5 if i % 2 == 0 else 0.22
        star.append((r * math.cos(a), r * math.sin(a)))
    m.prism(star, 0.1, CREAM, at=(x, -1.39, 1.35), bevel=0)


def pocket_watch(m):
    """A conductor's watch, open, with its chain."""
    lathe(m, [(1.4, 0), (1.5, 0.3), (1.44, 0.44), (1.3, 0.5), (1.22, 0.42)], BRASS, sides=28)
    lathe(m, [(1.24, 0.41), (0, 0.42)], '#fff8e6', sides=28)
    lathe(m, [(0.86, 0.425), (0.82, 0.43), (0.8, 0.425)], '#e6c98f', sides=20)
    for i in range(12):
        a = math.radians(90 - i * 30)
        big = i % 3 == 0
        r = 1.03
        mark(m, (r * math.cos(a), r * math.sin(a), 0.45), (0.25 if big else 0.14, 0.1 if big else 0.06), '#3a2a22', rot=(0, 0, math.degrees(a)))
    for angle, length, wide, z, ink in [(150, 0.6, 0.12, 0.47, '#2b2430'), (54, 0.92, 0.085, 0.5, '#2b2430'), (-70, 0.9, 0.035, 0.53, '#d2452f')]:
        a = math.radians(angle)
        m.box((math.cos(a) * length * 0.42, math.sin(a) * length * 0.42, z), (length * 1.1, wide, 0.03), ink, bevel=0, rot=(0, 0, angle))
    m.cyl((0, 0, 0.53), 0.09, 0.08, BRASS_LIGHT, sides=10, bevel=0)
    # Crown and bow at twelve o'clock.
    m.cyl((0, 1.6, 0.27), 0.17, 0.34, BRASS_LIGHT, sides=10, bevel=0.03, rot=(90, 0, 0))
    tube(m, [(0.34 * math.cos(a), 1.98 + 0.34 * math.sin(a), 0.24) for a in (i * math.tau / 12 for i in range(12))], 0.075, BRASS, sides=5, closed=True)
    n = 5 if clay.LIGHT else 7
    path = [(0.25, 2.3), (0.62, 2.5), (1.02, 2.52), (1.4, 2.36), (1.7, 2.06), (1.92, 1.7)]
    for i, (px, py) in enumerate(path):
        nx, ny = path[min(i + 1, len(path) - 1)]
        ox, oy = path[max(i - 1, 0)]
        turn = math.degrees(math.atan2(ny - oy, nx - ox))
        flat = i % 2 == 0
        points = [(0.25 * math.cos(a), 0.14 * math.sin(a), 0) for a in (k * math.tau / n for k in range(n))]
        tube(m, points, 0.06, BRASS if flat else BRASS_LIGHT, sides=4, closed=True, at=(px, py, 0.1 if flat else 0.15), rot=(0 if flat else 35, 0, turn))


def ticket_punch(m):
    """A conductor's hand punch, and a ticket it has made a hole in."""
    def paper(at, turn, ink, holes):
        w, h, n = 0.95, 0.52, 0.13
        edge = [(w, n - h), (w, h - n), (w - n, h), (n - w, h), (-w, h - n), (-w, n - h), (n - w, -h), (w - n, -h)]
        m.prism(edge, 0.05, ink, at=at, rot=(-90, 0, turn), bevel=0)
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))

        def on(x, y, up=0.03):
            return (at[0] + x * c - y * s, at[1] + x * s + y * c, at[2] + up)
        mark(m, on(0.12, 0.2), (1.0, 0.12), '#c2452f', rot=(0, 0, turn))
        mark(m, on(0.02, -0.06), (0.8, 0.07), '#8c6a4a', rot=(0, 0, turn))
        mark(m, on(-0.08, -0.25), (0.6, 0.07), '#8c6a4a', rot=(0, 0, turn))
        for x, y in holes:
            m.cyl(on(x, y), 0.1, 0.025, '#5f3a22', sides=10, bevel=0)
    paper((-1.35, -0.5, 0.03), 14, '#ffe7b0', [(-0.72, 0.15), (0.72, -0.2)])
    paper((-1.05, 0.5, 0.09), -16, CREAM, [(-0.7, -0.1)])
    z = 0.32
    # Two handles that open to the east, and the jaw to the west.
    for side in (-1, 1):
        tube(m, [(-0.5, -side * 0.16, z), (0.0, side * 0.08, z), (0.5, side * 0.42, z), (1.1, side * 0.62, z), (1.7, side * 0.66, z), (2.2, side * 0.52, z)],
             [0.2, 0.22, 0.19, 0.17, 0.17, 0.14], STEEL, sides=8)
        tube(m, [(0.78, side * 0.55, z), (1.1, side * 0.63, z), (1.7, side * 0.67, z), (2.24, side * 0.52, z)], [0.2, 0.235, 0.235, 0.19], '#c23b2c', sides=8)
    m.box((-0.72, 0.13, z), (0.95, 0.24, 0.42), STEEL, bevel=0.06, segments=1, rot=(0, 0, -5))
    m.box((-0.72, -0.17, z), (0.95, 0.24, 0.42), STEEL_DARK, bevel=0.06, segments=1, rot=(0, 0, 5))
    m.cyl((-1.0, 0.13, z + 0.22), 0.15, 0.16, BRASS, sides=12, bevel=0.03)
    m.cyl((0.0, 0, z + 0.06), 0.23, 0.5, BRASS, sides=14, bevel=0.05)
    tube(m, [(0.42, -0.26, z), (0.56, -0.12, z), (0.46, 0.0, z), (0.62, 0.12, z), (0.5, 0.26, z)], 0.055, BRASS_LIGHT, sides=5)


def card_stack(m):
    """The spare Train cards: a neat pile, and three that slid off."""
    def card(at, turn, thick=0.1, lean=(0, 0), face=False):
        w, h = 1.05, 1.55
        m.box(at, (w * 2, h * 2, thick), CREAM, bevel=0.03, rot=(lean[0], lean[1], turn), segments=1)
        turned = m.place(at, (lean[0], lean[1], turn))

        def on(x, y, up):
            return tuple(turned @ Vector((x, y, thick / 2 + up)))
        r = (lean[0], lean[1], turn)
        if not face:
            mark(m, on(0, 0, 0.012), (w * 1.76, h * 1.83), '#1f5f6b', rot=r)
            mark(m, on(0, 0, 0.024), (w * 1.5, h * 1.63), '#2c7f88', rot=r)
            lathe(m, [(0.66, 0), (0.66, 0.035), (0.5, 0.035), (0.5, 0)], '#f2c564', sides=20, at=on(0, 0, 0.015), rot=r)
            for k in range(3):
                mark(m, on(0, 0, 0.045), (1.1, 0.11), '#f2c564', rot=(lean[0], lean[1], turn + k * 60))
            m.cyl(on(0, 0, 0.04), 0.18, 0.05, '#f2c564', sides=12, bevel=0, rot=r)
        else:
            mark(m, on(0, 0, 0.012), (w * 1.76, h * 1.83), face, rot=r)
            mark(m, on(0, -0.12, 0.026), (1.1, 0.75), CREAM, rot=r)
            mark(m, on(0, 0.42, 0.026), (1.35, 0.2), CREAM, rot=r)
            for x in (-0.33, 0.33):
                m.cyl(on(x, -0.62, 0.012), 0.21, 0.04, CREAM, sides=12, bevel=0, rot=r)
                mark(m, on(x, -0.05, 0.04), (0.34, 0.36), face, rot=r)
    card((1.55, -0.55, 0.06), -24, face='#e9a21f')
    card((0.95, -0.2, 0.17), -11, face='#c9402f')
    rnd = random.Random(5)
    for i in range(6):
        w = rnd.uniform(-0.05, 0.05)
        m.box((-0.6 + w, 0.2 + rnd.uniform(-0.04, 0.04), 0.09 + i * 0.165), (2.1, 3.1, 0.15), CREAM if i % 2 else '#e3d0a8', bevel=0.02, rot=(0, 0, 4 + rnd.uniform(-2, 2)), segments=1)
    card((-0.58, 0.2, 1.09), 6)


def spare_trains(m):
    """A few Train pieces in the Player's colour, tipped out in a heap."""
    def wagon(at, rot, kind=0):
        turned = m.place(at, rot)

        def on(x, y, z):
            return tuple(turned @ Vector((x, y, z)))
        m.box(on(0, 0, 0.17), (1.22, 0.42, 0.12), '#4a3a34', bevel=0, rot=rot, segments=1)
        for x in (-0.4, 0.4):
            m.cyl(on(x, 0, 0.12), 0.125, 0.56, '#2e2724', sides=7, bevel=0, rot=(rot[0] + 90, rot[1], rot[2]))
        if kind == 0:
            m.box(on(0, 0, 0.47), (1.18, 0.54, 0.5), 'tint', bevel=0, rot=rot, segments=1)
            m.box(on(0, 0, 0.76), (1.26, 0.6, 0.13), CREAM, bevel=0.045, rot=rot, segments=1)
            for x in (-0.36, 0, 0.36):
                for side in (-1, 1):
                    turned_out = (turned @ Matrix.Rotation(math.radians(-90 * side), 4, 'X')).to_euler()
                    mark(m, on(x, side * 0.282, 0.54), (0.2, 0.2), '#ffe9b0', rot=[math.degrees(a) for a in turned_out])
        else:
            m.box(on(0, 0, 0.42), (1.18, 0.56, 0.4), 'tint', bevel=0.05, rot=rot, segments=1)
            for x, r in [(-0.33, 0.2), (0.02, 0.23), (0.35, 0.19)]:
                m.ball(on(x, 0, 0.62), (r * 1.1, r, r * 0.8), '#3b3230', detail=1)
    wagon((-0.75, 0.42, 0), (0, 0, 18))
    wagon((0.72, 0.58, 0), (0, 0, -28), 1)
    wagon((0.0, -0.6, 0), (0, 0, -6))
    wagon((1.62, -0.55, 0.3), (90, 0, 62))
    wagon((-0.02, 0.2, 0.82), (0, 6, 40))


def lamp(m):
    """A desk lamp seen from above: brass foot to the west, arm over, enamel shade to the east."""
    x = -2.0
    lathe(m, [(0, 0), (1.3, 0), (1.38, 0.12), (1.28, 0.28), (0.62, 0.42), (0.34, 0.6), (0.3, 0.85), (0, 0.9)], BRASS, sides=24, at=(x, 0, 0))
    m.ball((x + 0.1, -0.85, 0.36), (0.16, 0.16, 0.12), '#c23b2c', detail=1)
    tube(m, [(x, 0, 0.7), (x - 0.12, 0, 1.6), (x - 0.02, 0, 2.6), (x + 0.45, 0, 3.4), (x + 1.2, 0, 3.8), (x + 2.0, 0, 3.75), (x + 2.6, 0, 3.45)],
         0.15, BRASS_LIGHT, sides=8)
    at, rot = (1.1, -0.1, 1.35), (6, -14, 0)
    shade = lathe(m, [(1.98, 0.12), (1.86, 0.5), (1.5, 1.05), (0.95, 1.5), (0.55, 1.72)], '#2f7a57', sides=28, at=at, rot=rot)
    blend(shade, '#1f6b4c', '#3f9d6e', 1.3, 3.0)
    lathe(m, [(1.9, 0.02), (2.08, 0), (2.08, 0.14), (1.96, 0.18)], '#ffe08a', sides=28, at=at, rot=rot)
    lathe(m, [(0.42, 1.6), (1.4, 1.0), (1.94, 0.04)], '#fff0b8', sides=20, at=at, rot=rot)
    lathe(m, [(0.62, 1.66), (0.62, 1.84), (0.4, 1.98), (0.26, 2.2), (0, 2.24)], BRASS, sides=16, at=at, rot=rot)
    m.ball((1.1, -0.1, 1.75), 0.5, '#fff6d2', detail=1)


def shaded(build, height, dark=0.72):
    def run(m):
        build(m)
        settle(m, height, dark=dark, under=0.75)
    return run


if __name__ == '__main__':
    main({'mug': shaded(mug, 1.2), 'pocket-watch': shaded(pocket_watch, 0.3), 'ticket-punch': shaded(ticket_punch, 0.25, 0.85),
          'card-stack': shaded(card_stack, 0.6), 'spare-trains': shaded(spare_trains, 0.45), 'lamp': shaded(lamp, 1.0)})
