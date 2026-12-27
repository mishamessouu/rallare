"""Nature and the prairie: everything that stands between the Cities."""
import math
import os
import random
import sys

import bmesh
from mathutils import Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import clay  # noqa: E402
from clay import main  # noqa: E402
from sculpt import blend, blob, facets, paint, settle, stack, tube  # noqa: E402

BARK, BARK_DARK = '#8a5a36', '#6b4429'


def ring(sides, radius, z, seed, rough=0.1, star=0.0, squash=1.0, centre=(0, 0)):
    """An uneven ring of points. `star` pushes every second point out, for ridges."""
    rnd = random.Random(seed)
    out = []
    for i in range(sides):
        a = (i + rnd.uniform(-0.2, 0.2)) * math.tau / sides
        r = radius * (1 + rnd.uniform(-rough, rough) + (star if i % 2 == 0 else -star))
        out.append((centre[0] + r * math.cos(a), centre[1] + r * math.sin(a) * squash, z))
    return out


def tree(m):
    m.cyl((0, 0, 0.2), 0.085, 0.42, BARK, top=0.065, sides=4 if clay.LIGHT else 7, bevel=0)
    if clay.LIGHT:  # 105 copies: four lumps say the same as five
        for at, radii in [((0, 0.03, 0.66), (0.27, 0.26, 0.35)), ((-0.2, -0.04, 0.5), 0.21), ((0.21, 0.04, 0.54), 0.2), ((0.07, -0.18, 0.47), 0.2)]:
            m.ball(at, radii, 'tint', rot=(8, 13, 0))
        return settle(m, 0.88, dark=0.42)
    blob(m, [((0, 0.02, 0.58), (0.27, 0.26, 0.25)), ((-0.2, -0.04, 0.5), 0.19), ((0.21, 0.06, 0.53), 0.19),
             ((0.08, -0.18, 0.47), 0.18), ((0.02, 0.03, 0.8), 0.2)], 'tint', faces=250, voxel=0.026, smooth=2)
    settle(m, 0.88, dark=0.42)


def tree_tall(m):
    m.cyl((0, 0, 0.2), 0.075, 0.42, '#d9c7a4', top=0.055, sides=4 if clay.LIGHT else 7, bevel=0)
    blob(m, [((0.02, 0, 0.5), (0.25, 0.24, 0.17)), ((-0.03, 0, 0.74), (0.215, 0.21, 0.17)), ((0.015, 0, 0.96), (0.165, 0.16, 0.16)),
             ((0, 0, 1.14), (0.095, 0.095, 0.13))], 'tint', faces=235, voxel=0.024, smooth=1, loose=True)
    settle(m, 1.15, dark=0.42)


def pine(m):
    m.cyl((0, 0, 0.1), 0.085, 0.24, BARK_DARK, sides=3 if clay.LIGHT else 7, bevel=0)
    for j, (z, radius, height) in enumerate([(0.16, 0.38, 0.36), (0.42, 0.29, 0.34), (0.67, 0.2, 0.42)]):
        sides = (10, 10, 6)[j] if clay.LIGHT else 14
        out, tip = [], []
        for i in range(sides):
            a = (i + j * 0.7) * math.tau / sides
            r = radius * (1.0 if i % 2 == 0 else 0.84)
            c, s, drop = math.cos(a), math.sin(a), 0 if i % 2 == 0 else 0.03
            out.append((r * c, r * s, z + 0.03 + drop))
            tip.append((r * 0.62 * c, r * 0.62 * s, z + height * 0.42))
        rings = [out, [(0, 0, z + height)]] if clay.LIGHT else [out, tip, [(0, 0, z + height)]]
        skirt = stack(m, rings, 'tint', flat=False)

        def change(co, _normal, old, z=z, height=height, last=j == 2):
            """Light at the rim, dark where the next skirt covers it."""
            t = (co.z - z) / height
            k = 1.0 if t < 0.3 or last else 0.72 if t < 0.6 else 0.3
            return tuple(c * k for c in old)
        paint(skirt, change)


def palm(m):
    path = [(-0.1, 0, 0), (-0.06, 0, 0.22), (0.0, 0, 0.45), (0.09, 0, 0.7), (0.14, 0, 0.82)]
    tube(m, path, [0.085, 0.065, 0.058, 0.052, 0.05], '#b98a55', sides=5)
    top = Vector((0.14, 0, 0.84))
    for i in range(7):
        a = i * math.tau / 7 + 0.35
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        length = 0.46 if i % 2 else 0.5
        bm = bmesh.new()
        rows = []
        for t, wide, z in [(0, 0.05, 0), (0.35, 0.11, 0.1), (0.72, 0.1, 0.03), (1, 0.015, -0.16)]:
            mid = top + out * (t * length) + Vector((0, 0, z))
            rows.append([bm.verts.new(mid + side * wide + Vector((0, 0, -0.035))), bm.verts.new(mid + Vector((0, 0, 0.02))),
                         bm.verts.new(mid - side * wide + Vector((0, 0, -0.035)))])
        for low, high in zip(rows, rows[1:]):
            for k in range(3):
                n = (k + 1) % 3
                bm.faces.new((low[k], low[n], high[n], high[k]))
        m.mesh(bm, '#4f9a3c' if i % 2 else '#6cb548')
    for x, y in [(0.08, -0.08), (0.2, -0.07)]:
        m.ball((x, y, 0.8), 0.055, '#7a4a28', detail=1)
    settle(m, 0.7, dark=0.62)


def cactus(m):
    def limb(points, r):
        return [(p, r) for p in points]
    trunk = limb([(0, 0, z * 0.06) for z in range(1, 12)], 0.105)
    left = limb([(-0.1 - 0.045 * i, 0, 0.3) for i in range(4)] + [(-0.24, 0, 0.3 + 0.05 * i) for i in range(1, 5)], 0.068)
    right = limb([(0.1 + 0.045 * i, 0, 0.2) for i in range(4)] + [(0.24, 0, 0.2 + 0.05 * i) for i in range(1, 5)], 0.064)
    lump = blob(m, trunk + left + right, '#4f9355', faces=270, voxel=0.022, smooth=2)
    blend(lump, '#2f6b45', '#6fb566', 0.0, 0.7)
    for at in [(0, 0, 0.78), (-0.24, 0, 0.57), (0.24, 0, 0.47)]:
        m.ball(at, (0.055, 0.055, 0.04), '#f0607a', detail=1)


def bush(m):
    blob(m, [((0, 0.02, 0.14), (0.2, 0.18, 0.16)), ((-0.18, -0.03, 0.1), 0.13), ((0.18, 0.02, 0.11), 0.14), ((0.04, -0.13, 0.08), 0.12)],
         'tint', faces=190, voxel=0.024, smooth=1, cut=0.0, loose=True)
    settle(m, 0.27, dark=0.45)


def boulder(m, at, radii, seed, colour):
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
    for v in bm.verts:
        v.co *= rnd.uniform(0.84, 1.14)
        v.co.z = max(v.co.z, -0.45)
    return facets(m.mesh(bm, colour, at=at, rot=(0, 0, seed * 40), scale=radii))


def rock(m):
    boulder(m, (0, 0.02, 0.13), (0.24, 0.2, 0.24), 3, '#a59c8e')
    boulder(m, (0.23, -0.09, 0.07), (0.13, 0.12, 0.13), 5, '#b8ae9d')
    boulder(m, (-0.2, -0.11, 0.05), (0.09, 0.09, 0.09), 8, '#958b7e')
    settle(m, 0.3, dark=0.66)


BANDS = ['#d9804a', '#b8482f', '#eda565', '#a83d2a', '#e08d52']


def butte(m, centre, radius, levels, seed, squash=0.8):
    """Red bands, one on the other, with a sandy slope at the foot."""
    sides = 10 if clay.LIGHT else 14
    x, y = centre
    stack(m, [ring(sides, radius * 1.34, 0, seed, 0.05, 0, squash, centre), ring(sides, radius * 1.0, levels[0] * 1.6, seed, 0.05, 0.03, squash, centre)],
          '#d98a4e', bevel=0.015)
    z = levels[0]
    for i, thick in enumerate(levels[1:]):
        r = radius * [0.96, 1.0, 0.9, 0.97, 0.88][i % 5]
        stack(m, [ring(sides, r, z, seed, 0.05, 0.05, squash, centre), ring(sides, r * 0.97, z + thick, seed, 0.05, 0.05, squash, centre)],
              BANDS[(i + 1) % 5], bevel=0.02)
        z += thick
    stack(m, [ring(sides, radius * 0.95, z, seed, 0.05, 0.03, squash, centre), ring(sides, radius * 0.88, z + 0.06, seed, 0.05, 0.03, squash, centre)],
          '#eba864', bevel=0.02)


def mesa(m):
    butte(m, (-0.18, 0.06), 0.56, [0.12, 0.2, 0.12, 0.24, 0.13], 4)
    butte(m, (0.62, -0.14), 0.24, [0.08, 0.17, 0.1, 0.15], 9)
    settle(m, 0.5, dark=0.74)


STONE = ['#c4b29c', '#ab9a88', '#8f8279', '#756a6c']
SNOW, SNOW_DARK = '#fffdf6', '#dbe6f0'


def peak(m, centre, radius, height, seed, snow=0.56, sides=12, lean=(0.06, 0.03)):
    """Ridges that run down from one tip, with thick snow on top that ends in a zigzag."""
    cx, cy = centre
    rnd = random.Random(seed)
    turn = rnd.uniform(0, 1)
    size = [rnd.uniform(0.9, 1.12) for _ in range(sides)]

    def at(level, i, extra=0.0):
        """The point on the mountainside at this height, on ridge or valley i."""
        ridge = 1.0 if i % 2 == 0 else 0.74 + 0.1 * level
        r = radius * ((1 - level) ** 1.2 * size[i] * ridge + extra)
        a = (i + turn) * math.tau / sides
        return (cx + r * math.cos(a) + lean[0] * level, cy + r * math.sin(a) + lean[1] * level, height * level)

    def stone(p, j):
        a = math.atan2(p.y - cy, p.x - cx)
        light = math.cos(a - math.radians(215)) + rnd.uniform(-0.35, 0.35) + (0.25 if j == 0 else 0)
        return STONE[0 if light > 0.75 else 1 if light > 0.2 else 2 if light > -0.4 else 3]
    rows = [[at(level + (rnd.uniform(-0.07, 0.07) if level else 0), i) for i in range(sides)] for level in (0, 0.27, 0.6)] + [
            [(cx + lean[0], cy + lean[1], height * 0.98)]]
    stack(m, rows, stone)

    def white(p, j):
        a = math.atan2(p.y - cy, p.x - cx)
        return SNOW if math.cos(a - math.radians(225)) > -0.35 else SNOW_DARK
    edge = [snow + (-0.1 if i % 2 == 0 else 0.13) + rnd.uniform(-0.04, 0.04) for i in range(sides)]
    rim = [at(edge[i], i, 0.0) for i in range(sides)]
    lip = [at(edge[i] + 0.02, i, 0.045) for i in range(sides)]
    high = [at(0.84, i, 0.035) for i in range(sides)]
    top = [(cx + lean[0], cy + lean[1], height * 1.05)]
    stack(m, [lip, top] if clay.LIGHT else [rim, lip, high, top], white)


def mountain(m):
    peak(m, (0.02, 0.1), 0.92, 1.55, 3, snow=0.48)
    peak(m, (-0.62, -0.12), 0.58, 0.95, 7, snow=0.54, sides=10, lean=(0, 0.03))
    peak(m, (0.62, -0.2), 0.5, 0.72, 12, snow=0.6, sides=10, lean=(-0.02, 0.02))
    settle(m, 0.5, dark=0.72, under=1)


def mountain_small(m):
    peak(m, (0.06, 0.03), 0.62, 0.95, 5, sides=10, snow=0.5)
    peak(m, (-0.38, -0.12), 0.36, 0.5, 9, sides=8, snow=0.6, lean=(0, 0.02))
    settle(m, 0.35, dark=0.72, under=1)


def wheat(m):
    """Three tied sheaves on a soft golden patch, their ears spread like a crown, and loose tufts between them."""
    patch = stack(m, [ring(9, 0.5, 0, 3, 0.09, 0, 0.72), ring(9, 0.4, 0.045, 3, 0.09, 0, 0.72)], '#ffffff', flat=False)
    blend(patch, '#d9a03a', '#f3c354', 0, 0.045)
    for x, y in [(-0.03, -0.2), (-0.36, -0.13), (0.36, -0.03)]:
        m.cyl((x, y, 0.1), 0.055, 0.17, '#ffd766', top=0, sides=5, bevel=0)
    for x, y, size, turn in [(-0.24, 0.0, 1.0, 0), (0.2, 0.16, 0.95, 0.3), (0.13, -0.2, 0.9, 0.7)]:
        n = 6 if clay.LIGHT else 10

        def level(r, z, inner=1.0, drop=0.0):
            """A ring where every second point is pulled in and down."""
            return [(x + size * r * (inner if k % 2 else 1) * math.cos(k * math.tau / n + turn),
                     y + size * r * (inner if k % 2 else 1) * math.sin(k * math.tau / n + turn), size * (z - (drop if k % 2 else 0))) for k in range(n)]
        sheaf = stack(m, [level(0.12, 0.05), level(0.06, 0.24), level(0.21, 0.52, 0.56, 0.12), [(x, y, size * 0.45)]], '#ffffff', flat=False)
        blend(sheaf, '#d29a38', '#ffe486', 0.22, 0.46)
        stack(m, [level(0.085, 0.2), level(0.085, 0.27)], '#c23b2c', flat=False, cap=False)


def barn(m):
    wall = [(-0.3, 0), (0.3, 0), (0.3, 0.32), (0.2, 0.5), (0, 0.6), (-0.2, 0.5), (-0.3, 0.32)]
    m.prism(wall, 0.66, '#d0432f', bevel=0.012)
    outer = [(-0.37, 0.27), (-0.235, 0.54), (0, 0.665), (0.235, 0.54), (0.37, 0.27)]
    inner = [(0.3, 0.27), (0.18, 0.475), (0, 0.57), (-0.18, 0.475), (-0.3, 0.27)]
    m.prism(outer + inner, 0.76, '#b53226', bevel=0.01)
    for y in (-0.38, 0.38):
        m.prism([(x * 1.03, z * 1.02) for x, z in outer] + [(x * 0.96, z - 0.005) for x, z in inner], 0.075, '#fff0d6', at=(0, y, 0), bevel=0.01)
    front = -0.34
    m.box((0, front, 0.15), (0.31, 0.03, 0.32), '#fff4df', bevel=0, segments=1)
    for x in (-0.07, 0.07):
        m.box((x, front - 0.014, 0.145), (0.105, 0.02, 0.25), '#8f2a1f', bevel=0, segments=1)
    m.box((0, front, 0.43), (0.14, 0.03, 0.12), '#fff4df', bevel=0, segments=1)
    m.box((0, front - 0.014, 0.43), (0.08, 0.02, 0.07), '#4a2a1e', bevel=0)
    m.box((0, 0.06, 0.7), (0.17, 0.17, 0.16), '#fff0d6', bevel=0.01, segments=1)
    m.cyl((0, 0.06, 0.84), 0.17, 0.15, '#4f7f8c', top=0.0, sides=4, bevel=0, rot=(0, 0, 45))
    settle(m, 0.3, dark=0.72)


def windmill(m):
    turn = (0, 0, 22.5)
    m.cyl((0, 0, 0.07), 0.35, 0.14, '#b3a696', sides=8, bevel=0.025, rot=turn)
    # Shingles in four steps, each a little over the one below.
    for i, ink in enumerate(['#d79a58', '#c78748', '#d79a58', '#c78748']):
        low = 0.31 - 0.034 * i
        m.cyl((0, 0, 0.23 + 0.19 * i), low, 0.2, ink, top=low - 0.05, sides=8, bevel=0, rot=turn)
    m.cyl((0, 0, 0.9), 0.23, 0.07, '#fff0d6', sides=8, bevel=0.02, rot=turn)
    m.ball((0, 0, 0.94), (0.21, 0.23, 0.2), '#3f7f8f')
    m.cyl((0, -0.2, 0.98), 0.045, 0.2, '#6b4429', sides=7, bevel=0, rot=(90, 0, 0))
    m.box((0, -0.29, 0.24), (0.15, 0.05, 0.24), '#fff0d6', bevel=0.01, segments=1)
    m.box((0, -0.31, 0.225), (0.09, 0.04, 0.2), '#5b3822', bevel=0, segments=1)
    settle(m, 0.5, dark=0.75)


def windmill_blades(m):
    m.cyl((0, 0, 0), 0.085, 0.12, '#d9573f', sides=8, bevel=0.025, rot=(90, 0, 0))
    for k in range(4):
        a = math.radians(k * 90 + 20)

        def spin(points):
            return [(x * math.cos(a) - z * math.sin(a), x * math.sin(a) + z * math.cos(a)) for x, z in points]
        m.prism(spin([(-0.028, 0.03), (0.028, 0.03), (0.028, 0.68), (-0.028, 0.68)]), 0.06, '#7a4a28', bevel=0)
        m.prism(spin([(0.02, 0.16), (0.2, 0.16), (0.23, 0.5), (0.02, 0.5)]), 0.035, '#fff6e2', bevel=0)
        m.prism(spin([(0.02, 0.5), (0.23, 0.5), (0.245, 0.67), (0.02, 0.67)]), 0.035, '#e0634a', bevel=0)


def bison(m):
    lump = blob(m, [((0.12, 0, 0.36), (0.22, 0.17, 0.22)), ((-0.12, 0, 0.3), (0.24, 0.145, 0.155)), ((0.36, 0, 0.24), (0.13, 0.115, 0.14)),
                    ((0.42, 0, 0.12), (0.06, 0.06, 0.1))], '#6b3f26', faces=420, smooth=4)

    def coat(co, _normal, _old):
        t = min(1, max(0, (co.x + 0.02) / 0.1))
        a, b = (0.33, 0.13, 0.055), (0.085, 0.034, 0.018)
        k = 0.7 + 0.5 * min(1, co.z / 0.5)
        return tuple((p + (q - p) * t) * k for p, q in zip(a, b))
    paint(lump, coat)
    for x, y in [(-0.25, 0.08), (-0.25, -0.08), (0.14, 0.09), (0.14, -0.09)]:
        m.cyl((x, y, 0.09), 0.045, 0.2, '#4a2a1a', top=0.055, sides=4 if clay.LIGHT else 7, bevel=0)
    for side in (-1, 1):
        tube(m, [(0.34, side * 0.08, 0.32), (0.36, side * 0.17, 0.34), (0.37, side * 0.18, 0.44)], [0.03, 0.026, 0.008], '#fff0cf', sides=6)
        m.ball((0.45, side * 0.075, 0.25), 0.018, '#1c100a', detail=1)
    tube(m, [(-0.34, 0, 0.34), (-0.41, 0, 0.26), (-0.42, 0, 0.16)], [0.02, 0.016, 0.03], '#4a2a1a', sides=5)


def sail(m, corners, bulge, colour, stripe=None):
    """A thick triangle of cloth, blown out to the south. Corners: foot at the mast, far foot, top."""
    a, b, c = (Vector(p) for p in corners)
    steps = 3 if clay.LIGHT else 5
    bm = bmesh.new()

    def point(u, v, back):
        p = a.lerp(b, u * (1 - v)) + (c - a) * v
        fat = math.sin(math.pi * min(1, u + 0.05)) * (1 - v) * bulge
        return p + Vector((0, -fat - (0 if back else 0.022), 0))
    grid = {(i, j, s): bm.verts.new(point(i / steps, j / steps, s)) for i in range(steps + 1) for j in range(steps + 1) for s in (0, 1)}
    for i in range(steps):
        for j in range(steps):
            for s in (0, 1):
                bm.faces.new((grid[i, j, s], grid[i + 1, j, s], grid[i + 1, j + 1, s], grid[i, j + 1, s]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0005)
    edge = [e for e in bm.edges if e.is_boundary]
    bmesh.ops.bridge_loops(bm, edges=edge) if edge else None
    mesh = m.mesh(bm, colour)
    if stripe:
        from clay import rgb
        layer = mesh.color_attributes['Color']
        low, high = a.z + (c.z - a.z) * 0.39, a.z + (c.z - a.z) * 0.61
        for poly in mesh.polygons:
            if low < poly.center.z < high:
                for loop in poly.loop_indices:
                    layer.data[loop].color = rgb(stripe)


def sailboat(m):
    def deck(z, grow, bow):
        side = [(-0.4, 0.1), (-0.2, 0.17), (0.1, 0.17), (0.32, 0.09)]
        pts = [(x * grow, -y * grow, z) for x, y in side] + [(bow, 0, z)] + [(x * grow, y * grow, z) for x, y in reversed(side)]
        return pts
    stack(m, [deck(0, 0.74, 0.36), deck(0.1, 0.92, 0.46), deck(0.17, 1.0, 0.53)], lambda p, j: '#fff4e0' if j == 1 or p.z > 0.16 else '#d2452f', flat=False)
    stack(m, [deck(0.165, 0.8, 0.4), deck(0.19, 0.78, 0.38)], '#c08a4e', flat=False)
    m.cyl((0.03, 0, 0.6), 0.02, 0.92, '#7a4a28', sides=6, bevel=0)
    sail(m, [(0.0, 0, 0.27), (-0.42, 0, 0.27), (0.02, 0, 1.0)], 0.1, '#fff8ea', '#ef7d4e')
    sail(m, [(0.08, 0, 0.27), (0.46, 0, 0.24), (0.05, 0, 0.9)], 0.09, '#ffe2a6')
    m.prism([(0.03, 1.0), (0.03, 1.1), (-0.14, 1.05)], 0.025, '#d2452f', bevel=0)


def whale(m):
    body = [((0.3, 0, 0.12), (0.36, 0.3, 0.27)), ((0.0, 0, 0.12), (0.4, 0.27, 0.24)), ((-0.32, 0, 0.12), (0.24, 0.17, 0.15)),
            ((-0.53, 0, 0.24), (0.14, 0.1, 0.12), (0, 40, 0)), ((-0.63, 0, 0.37), (0.12, 0.08, 0.08), (0, 60, 0))]
    flukes = [((-0.71, s * 0.17, 0.5), (0.12, 0.21, 0.05), (s * 14, 20, s * 24)) for s in (-1, 1)]
    lump = blob(m, body + flukes, '#3f7fa6', faces=620, voxel=0.028, smooth=4, cut=0.0)

    def skin(co, _normal, _old):
        belly = co.x > 0.05 and co.z < 0.1 + 0.05 * co.x
        if belly:
            return (0.78, 0.85, 0.84)
        k = 0.75 + 0.6 * min(1, co.z / 0.5)
        return (0.035 * k, 0.17 * k, 0.31 * k)
    paint(lump, skin)
    for s in (-1, 1):
        m.ball((0.5, s * 0.235, 0.18), 0.032, '#14222c', detail=1)
        m.ball((0.1, s * 0.33, 0.06), (0.17, 0.1, 0.035), '#2f6787', detail=1, rot=(s * -15, 0, s * -35))
    # The spout, and foam where the body meets the sea.
    tube(m, [(0.3, 0, 0.34), (0.3, 0, 0.52), (0.3, 0, 0.62)], [0.03, 0.035, 0.05], '#e9f8fb', sides=7)
    for x, y, z, r in [(0.3, 0, 0.7, 0.08), (0.19, 0, 0.66, 0.065), (0.41, 0, 0.66, 0.065), (0.13, 0, 0.57, 0.045), (0.47, 0, 0.57, 0.045)]:
        m.ball((x, y, z), r, '#f6fdff', detail=1)
    n = 3 if clay.LIGHT else 6
    for start, stop, reach in [(200, 262, 1.0), (285, 350, 1.0), (20, 75, 1.0), (215, 250, 1.22), (300, 335, 1.2)]:
        steps = [math.radians(start + (stop - start) * i / n) for i in range(n + 1)]
        tube(m, [(0.06 + 0.66 * reach * math.cos(a), 0.37 * reach * math.sin(a), 0.0) for a in steps],
             [0.008, 0.03, 0.042, 0.046, 0.042, 0.03, 0.008][::6 // n], '#e6f6f8', sides=5, flat=0.6)


def cloud(m):
    lump = blob(m, [((0, 0, 0.3), (0.42, 0.32, 0.3)), ((-0.42, 0.02, 0.2), (0.32, 0.26, 0.2)), ((0.42, -0.02, 0.22), (0.34, 0.27, 0.22)),
                    ((0.16, 0.04, 0.48), (0.27, 0.24, 0.22)), ((-0.18, -0.1, 0.36), 0.22), ((0.72, 0, 0.14), (0.18, 0.16, 0.13)),
                    ((-0.7, 0, 0.12), (0.17, 0.15, 0.11))], '#ffffff', faces=520, voxel=0.035, smooth=3, cut=0.04)
    blend(lump, '#cfdcea', '#ffffff', 0.04, 0.32)


if __name__ == '__main__':
    main({'tree': tree, 'tree-tall': tree_tall, 'pine': pine, 'palm': palm, 'cactus': cactus, 'bush': bush, 'rock': rock, 'mesa': mesa,
          'mountain': mountain, 'mountain-small': mountain_small, 'wheat': wheat, 'barn': barn, 'windmill': windmill,
          'windmill-blades': windmill_blades, 'bison': bison, 'sailboat': sailboat, 'whale': whale, 'cloud': cloud})
