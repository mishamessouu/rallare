"""One landmark for each famous City, and a lighthouse for the coast. Toy versions, our own shapes.

    blender -b --factory-startup -P art/landmarks.py -- --preview /tmp/preview needle
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clay import Matrix, main  # noqa: E402
from cities import knob, shaded  # noqa: E402
from sculpt import blob  # noqa: E402

WHITE, CREAM, STONE, DARK = '#fbf4e2', '#f4e2bd', '#c9b48d', '#3d343c'
RED, ORANGE, GOLD, GLOW = '#d8452e', '#ee7d2b', '#f2b233', '#ffd56b'
GREEN, TEAL, BLUE, PINK = '#7fa84a', '#1fa39c', '#2b6fb8', '#e2497f'


def lean(m, build, matrix):
    """Move everything that `build` adds."""
    before = len(m.parts['clay'])
    build()
    for mesh in m.parts['clay'][before:]:
        mesh.transform(matrix)


def ring(radius, at, steps=20, plane='xz'):
    x, y, z = at
    turns = [math.tau * i / steps for i in range(steps)]
    if plane == 'xz':
        return [(x + radius * math.cos(a), y, z + radius * math.sin(a)) for a in turns]
    return [(x + radius * math.cos(a), y + radius * math.sin(a), z) for a in turns]


def needle(m):
    m.cyl((0, 0, 0.04), 0.46, 0.08, GREEN, sides=20, bevel=0.03)
    for i in range(3):
        a = math.radians(-90 + 120 * i)
        path = [(0.38, 0.05), (0.21, 0.42), (0.09, 0.82), (0.12, 1.1), (0.22, 1.3)]
        m.tube([(r * math.cos(a), r * math.sin(a), z) for r, z in path], [0.075, 0.06, 0.055, 0.055, 0.05], WHITE, sides=9)
    m.cyl((0, 0, 0.66), 0.06, 1.2, ORANGE, sides=9, bevel=0)
    # A wide white plate, a dark ring of windows, a small orange cap and a long spire
    m.lathe([(0.14, 1.2), (0.36, 1.31), (0.41, 1.35), (0.40, 1.39), (0.3, 1.42)], WHITE, sides=24)
    m.cyl((0, 0, 1.45), 0.26, 0.09, DARK, sides=20, bevel=0)
    m.lathe([(0.31, 1.49), (0.31, 1.525), (0.2, 1.59), (0.1, 1.63), (0.06, 1.7), (0, 1.7)], ORANGE, sides=20)
    m.cyl((0, 0, 1.87), 0.042, 0.42, WHITE, top=0.014, sides=9, bevel=0)
    knob(m, (0, 0, 2.09), 0.04, RED)


def gate_bridge(m):
    paint = '#d9502c'
    m.box((0, 0, 0.32), (2.0, 0.3, 0.07), paint, bevel=0.015, segments=1)
    m.box((0, 0, 0.362), (2.0, 0.19, 0.02), '#54505a', bevel=0)
    for x in (-0.55, 0.55):
        m.cyl((x, 0, 0.07), 0.24, 0.14, STONE, sides=12, bevel=0.03)
        for y in (-0.17, 0.17):
            m.box((x, y, 0.3), (0.15, 0.11, 0.5), paint, bevel=0.018, segments=1)
            m.box((x, y, 0.78), (0.12, 0.09, 0.62), paint, bevel=0.018, segments=1)
        for z, h in ((0.62, 0.07), (0.84, 0.07), (1.05, 0.1)):
            m.box((x, 0, z), (0.1, 0.34, h), paint, bevel=0)
    for x in (-0.95, 0.95):
        m.box((x, 0, 0.15), (0.14, 0.34, 0.3), STONE, bevel=0.025, segments=1)

    def sag(x):
        d = abs(x)
        return 0.42 + 0.66 * (d / 0.55) ** 2 if d <= 0.55 else 0.4 + 0.68 * ((1 - d) / 0.45) ** 1.5
    for y in (-0.17, 0.17):
        m.tube([(x / 20, y, sag(x / 20)) for x in (-20, -15.5, -11, -8, -5, -2, 2, 5, 8, 11, 15.5, 20)], 0.028, paint, sides=9)
        for x in (-0.8, -0.35, -0.18, 0, 0.18, 0.35, 0.8) if y < 0 else (-0.35, 0.35):
            m.box((x, y, (sag(x) + 0.34) / 2), (0.022, 0.022, max(0.04, sag(x) - 0.34)), paint, bevel=0)


def ferris_wheel(m):
    z, r = 0.8, 0.56
    m.box((0, 0, 0.05), (0.9, 0.62, 0.1), '#9a6340', bevel=0.025, segments=1)
    m.box((0, 0, 0.105), (0.76, 0.48, 0.03), TEAL, bevel=0)
    for y in (-0.2, 0.2):
        for x in (-0.28, 0.28):
            m.tube([(x, y * 1.15, 0.1), (0, y * 0.85, z)], 0.04, WHITE, sides=9)
    for y in (-0.09, 0.09):
        m.tube(ring(r, (0, y, z), 24), 0.036, RED, sides=9, closed=True)
        for i in range(4 if y < 0 else 0):
            a = math.pi * (i + 0.5) / 4
            x, dz = r * math.cos(a), r * math.sin(a)
            m.tube([(-x, y, z - dz), (x, y, z + dz)], 0.018, WHITE, sides=4)
    m.cyl((0, 0, z), 0.1, 0.46, GOLD, sides=12, bevel=0.015, rot=(90, 0, 0))
    colours = (GOLD, TEAL, PINK, BLUE, ORANGE, '#7fa84a', '#8d5bb0', TEAL)
    for i, colour in enumerate(colours):
        a = math.tau * (i + 0.5) / 8
        x, dz = r * math.cos(a), r * math.sin(a)
        m.box((x, 0, z + dz - 0.09), (0.13, 0.13, 0.09), WHITE, bevel=0)
        m.lathe([(0.115, 0), (0.1, 0.05), (0, 0.1)], colour, at=(x, 0, z + dz - 0.04), sides=9)


def star(points, outer, inner):
    return [((outer if i % 2 == 0 else inner) * math.sin(math.pi * i / points), (outer if i % 2 == 0 else inner) * math.cos(math.pi * i / points)) for i in range(points * 2)]


def die(m, at, size, turn, tilt=0):
    def build():
        m.box((0, 0, size / 2), (size,) * 3, WHITE, bevel=size * 0.16)
        s = size / 2 + 0.002
        for x, y in ((-0.25, -0.25), (0.25, 0.25), (0, 0), (-0.25, 0.25), (0.25, -0.25)):
            m.cyl((x * size, y * size, size), size * 0.095, 0.012, RED, sides=6, bevel=0)
        for x, z in ((-0.23, 0.27), (0, 0.5), (0.23, 0.73)):
            m.cyl((x * size, -s, z * size), size * 0.095, 0.012, RED, sides=6, bevel=0, rot=(90, 0, 0))
    lean(m, build, m.place(at, (tilt, 0, turn)))


def casino(m):
    m.cyl((0, 0, 0.03), 0.56, 0.06, '#7c3f8c', sides=24, bevel=0.02)
    m.box((-0.08, 0.2, 0.42), (0.66, 0.32, 0.76), PINK, bevel=0.035)
    m.box((-0.08, 0.2, 0.82), (0.74, 0.4, 0.07), GOLD, bevel=0.02, segments=1)
    m.box((-0.08, 0.2, 0.94), (0.4, 0.26, 0.2), PINK, bevel=0)
    m.box((-0.08, 0.2, 1.05), (0.47, 0.33, 0.06), GOLD, bevel=0.02, segments=1)
    for x in (-0.32, -0.16, 0, 0.16):
        m.box((x, 0.035, 0.52), (0.07, 0.03, 0.46), GLOW, bevel=0)
    m.box((-0.08, 0, 0.2), (0.5, 0.2, 0.06), GOLD, bevel=0)
    # The big sign
    m.box((0.38, 0.0, 0.5), (0.09, 0.09, 0.94), TEAL, bevel=0)
    m.box((0.38, -0.02, 0.84), (0.3, 0.08, 0.2), TEAL, bevel=0.03, segments=1)
    for x in (0.29, 0.38, 0.47):
        knob(m, (x, -0.07, 0.84), 0.034, GLOW)
    m.prism(star(5, 0.25, 0.11), 0.1, GOLD, at=(0.38, -0.03, 1.18), rot=(-18, 0, 0), bevel=0.015)
    die(m, (-0.2, -0.27, 0.06), 0.27, 18)
    die(m, (0.14, -0.3, 0.06), 0.22, -24)


def arch(m):
    m.lathe([(0.6, 0), (0.58, 0.05), (0.42, 0.1), (0, 0.12)], GREEN, sides=20)
    steps = 22
    points, radii = [], []
    for i in range(steps + 1):
        t = i / steps * 2 - 1
        x = 0.5 * math.copysign(abs(t) ** 0.82, t) if t else 0
        z = 1.46 - 1.4 * (math.cosh(2.3 * x / 0.5) - 1) / (math.cosh(2.3) - 1)
        points.append((x, 0, z))
        radii.append(0.08 + 0.055 * abs(t))
    m.tube(points, radii, '#b4d0de', sides=4)
    for x, y, s in ((-0.24, -0.3, 0.08), (0.27, -0.26, 0.1), (0.06, -0.38, 0.065)):
        m.ball((x, y, 0.12), (s, s, s * 1.1), '#4f8a45', detail=2)


def statue(m):
    robe, light = '#58ae94', '#7cc7ab'
    m.cyl((0, 0, 0.05), 0.38, 0.1, STONE, sides=20, bevel=0.025)
    m.cyl((0, 0, 0.27), 0.29, 0.36, CREAM, top=0.22, sides=4, bevel=0.025, rot=(0, 0, 45))
    m.box((0, 0, 0.46), (0.4, 0.4, 0.06), STONE, bevel=0.015, segments=1)
    m.lathe([(0.19, 0.48), (0.17, 0.75), (0.15, 0.98), (0.17, 1.1), (0.12, 1.19), (0.05, 1.22)], robe, sides=10)
    m.tube([(0.16, -0.06, 1.1), (0.06, -0.17, 0.9), (-0.08, -0.17, 0.66), (-0.12, -0.14, 0.5)], [0.05, 0.06, 0.055, 0.04], light, sides=9)
    m.ball((0, -0.02, 1.3), (0.105, 0.105, 0.125), light, detail=2)
    # The crown
    m.cyl((0, -0.01, 1.37), 0.115, 0.05, robe, sides=12, bevel=0)
    for i in range(7):
        a = math.radians(-72 + 24 * i)
        m.cyl((0.18 * math.sin(a), 0, 1.38 + 0.16 * math.cos(a)), 0.032, 0.16, light, top=0.004, sides=9, bevel=0, rot=(0, math.degrees(a), 0))
    # The torch, high in her right hand
    m.tube([(-0.13, 0, 1.08), (-0.25, -0.02, 1.28), (-0.27, -0.03, 1.52)], [0.065, 0.055, 0.045], robe, sides=9)
    m.cyl((-0.27, -0.03, 1.57), 0.05, 0.1, GOLD, top=0.1, sides=9, bevel=0)
    m.lathe([(0.07, 0), (0.09, 0.06), (0.05, 0.16), (0, 0.24)], ORANGE, at=(-0.27, -0.03, 1.61), sides=9)
    # The book
    m.box((0.2, -0.1, 0.98), (0.09, 0.18, 0.25), light, bevel=0.015, rot=(0, 12, 10), segments=1)


def skyscrapers(m):
    m.box((0, 0, 0.03), (0.98, 0.76, 0.06), '#b9b4a8', bevel=0.02, segments=1)

    def bands(x, y, w, d, z0, z1, step, colour):
        z = z0
        while z < z1:
            m.box((x, y, z), (w + 0.015, d + 0.015, 0.045), colour, bevel=0)
            z += step
    ink, glass = '#3f4a63', '#ffd98a'
    for w, h in ((0.36, 0.86), (0.28, 1.18), (0.19, 1.42)):
        m.box((-0.04, 0.1, h / 2 + 0.04), (w, w, h), ink, bevel=0.018, segments=1)
    bands(-0.04, 0.1, 0.36, 0.36, 0.2, 0.84, 0.15, glass)
    bands(-0.04, 0.1, 0.28, 0.28, 0.98, 1.16, 0.13, glass)
    bands(-0.04, 0.1, 0.19, 0.19, 1.31, 1.4, 0.13, glass)
    for x in (-0.09, 0.01):
        m.cyl((x, 0.1, 1.6), 0.02, 0.3, WHITE, sides=9, bevel=0)
    # A slanted glass tower
    m.prism([(-0.13, 0), (0.13, 0), (0.13, 1.0), (-0.13, 0.74)], 0.28, TEAL, at=(0.32, -0.02, 0.05), bevel=0.018)
    for z in (0.2, 0.36, 0.52, 0.68):
        m.box((0.32, -0.165, z), (0.2, 0.02, 0.06), '#bfeae2', bevel=0)
    # An old stone tower with a gold top
    m.box((-0.33, -0.1, 0.3), (0.26, 0.28, 0.5), CREAM, bevel=0.02, segments=1)
    m.box((-0.33, -0.1, 0.62), (0.18, 0.19, 0.2), CREAM, bevel=0.018, segments=1)
    m.cyl((-0.33, -0.1, 0.81), 0.13, 0.2, GOLD, top=0.015, sides=4, bevel=0.01, rot=(0, 0, 45))
    for x in (-0.4, -0.33, -0.26):
        m.box((x, -0.245, 0.31), (0.035, 0.02, 0.34), '#8a5b4a', bevel=0)
    m.box((0.02, -0.22, 0.19), (0.24, 0.2, 0.3), RED, bevel=0.02, segments=1)
    m.box((0.02, -0.22, 0.35), (0.27, 0.23, 0.04), CREAM, bevel=0)


def capitol(m):
    roof = '#9db4c4'
    m.box((0, 0, 0.04), (1.12, 0.66, 0.08), GREEN, bevel=0.03, segments=1)
    m.box((0, 0.04, 0.22), (0.98, 0.34, 0.3), WHITE, bevel=0.02, segments=1)
    m.box((0, 0.04, 0.385), (0.9, 0.28, 0.04), roof, bevel=0)
    for x in (-0.42, 0.42):
        m.box((x, 0.02, 0.25), (0.24, 0.44, 0.35), WHITE, bevel=0.02, segments=1)
        m.box((x, 0.02, 0.435), (0.18, 0.38, 0.03), roof, bevel=0)
        for dx in (-0.06, 0.06):
            m.box((x + dx, -0.205, 0.26), (0.05, 0.02, 0.18), '#6d8296', bevel=0)
    # The porch: steps, columns and a pediment
    for i in range(3):
        m.box((0, -0.27 + 0.05 * i, 0.07 + 0.04 * i), (0.46, 0.16, 0.05), CREAM, bevel=0)
    m.box((0, -0.1, 0.3), (0.42, 0.08, 0.24), '#6d8296', bevel=0)
    for x in (-0.18, -0.06, 0.06, 0.18):
        m.cyl((x, -0.19, 0.29), 0.032, 0.24, WHITE, sides=9, bevel=0)
    m.prism([(-0.26, 0), (0.26, 0), (0.26, 0.04), (0, 0.15), (-0.26, 0.04)], 0.22, WHITE, at=(0, -0.13, 0.4), bevel=0.012)
    # The dome
    m.cyl((0, 0.05, 0.47), 0.3, 0.16, WHITE, sides=16, bevel=0.015)
    m.cyl((0, 0.05, 0.63), 0.19, 0.2, '#6d8296', sides=16, bevel=0)
    for i in range(10):
        a = math.tau * i / 10
        m.cyl((0.225 * math.cos(a), 0.05 + 0.225 * math.sin(a), 0.63), 0.03, 0.2, WHITE, sides=9, bevel=0)
    m.cyl((0, 0.05, 0.75), 0.27, 0.05, WHITE, sides=16, bevel=0.012)
    m.lathe([(0.24, 0), (0.24, 0.08), (0.21, 0.19), (0.15, 0.28), (0.07, 0.33), (0.07, 0.42), (0, 0.45)], WHITE, at=(0, 0.05, 0.77), sides=16)
    m.lathe([(0.05, 0), (0.035, 0.08), (0, 0.18)], GOLD, at=(0, 0.05, 1.2), sides=9)


def oil_derrick(m):
    beam = '#e04a2f'
    m.cyl((0, 0, 0.03), 0.52, 0.06, '#e6c68a', sides=18, bevel=0.02)
    m.box((0, 0, 0.09), (0.7, 0.7, 0.08), '#c98f55', bevel=0.02, segments=1)

    def half(z):
        return 0.29 - 0.2 * (z - 0.1) / 1.0
    corners = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    for x, y in corners:
        m.tube([(x * half(0.1), y * half(0.1), 0.1), (x * half(1.1), y * half(1.1), 1.1)], 0.036, beam, sides=9)
    levels = (0.12, 0.5, 0.82, 1.08)
    for low, high in zip(levels, levels[1:]):
        for (x, y), (u, v) in zip(corners, corners[1:] + corners[:1]):
            a, b = half(low), half(high)
            m.tube([(x * b, y * b, high), (u * b, v * b, high)], 0.026, beam, sides=4)
            if y > 0 and v > 0:
                continue  # the back needs no crosses
            m.tube([(x * a, y * a, low), (u * b, v * b, high)], 0.019, CREAM, sides=4)
            m.tube([(u * a, v * a, low), (x * b, y * b, high)], 0.019, CREAM, sides=4)
    m.box((0, 0, 1.13), (0.25, 0.25, 0.07), GOLD, bevel=0.015, segments=1)
    # It struck oil: a fat plume that falls back in drops
    oil = '#2c2630'
    m.lathe([(0.05, 0.1), (0.055, 1.15), (0.08, 1.38), (0.12, 1.52)], oil, sides=9)
    lumps = [((0, 0, 1.62), (0.11, 0.11, 0.11))]
    lumps += [((0.14 * math.cos(a), 0.14 * math.sin(a), 1.53 + 0.04 * math.sin(3 * a)), 0.07) for a in (math.tau * i / 6 + 0.4 for i in range(6))]
    blob(m, lumps, oil, faces=100, voxel=0.03, smooth=3)
    for x, y, z, r in ((-0.31, -0.1, 1.34, 0.06), (0.32, -0.12, 1.24, 0.065), (-0.37, -0.12, 1.08, 0.045), (0.27, 0.12, 1.45, 0.05)):
        knob(m, (x, y, z), r, oil)
    for x, y in ((-0.42, -0.26), (-0.3, -0.38)):
        m.cyl((x, y, 0.15), 0.08, 0.19, TEAL, sides=10, bevel=0)


def rocket(m):
    m.cyl((0, 0, 0.04), 0.46, 0.08, '#8f8a8c', sides=18, bevel=0.02)
    puffs = ((-0.26, -0.18, 0.15), (0.02, -0.3, 0.17), (0.29, -0.12, 0.15), (-0.24, 0.17, 0.14), (0.2, 0.2, 0.15), (0, 0, 0.2))
    blob(m, [((x, y, 0.13), (r, r, r * 0.85)) for x, y, r in puffs], WHITE, faces=260, voxel=0.035, smooth=2, cut=0.06)
    m.lathe([(0.1, 0.2), (0.15, 0.3)], '#8f8a8c', sides=12)
    m.lathe([(0.15, 0.3), (0.215, 0.5), (0.235, 0.75), (0.21, 1.05), (0.165, 1.25)], WHITE, sides=16)
    m.lathe([(0.168, 1.24), (0.11, 1.42), (0.05, 1.54), (0, 1.58)], RED, sides=16)
    m.lathe([(0.226, 0.48), (0.238, 0.58), (0.2, 0.58)], RED, sides=16)
    for a in (-90, 0, 90, 180):
        m.prism([(0.17, 0.62), (0.19, 0.3), (0.4, 0.1), (0.42, 0.36), (0.33, 0.52)], 0.06, RED, rot=(0, 0, a + 45), bevel=0.012)
    m.cyl((0, -0.2, 0.93), 0.1, 0.08, GOLD, sides=14, bevel=0.01, rot=(84, 0, 0))
    m.cyl((0, -0.235, 0.93), 0.068, 0.04, '#4aa9d8', sides=14, bevel=0, rot=(84, 0, 0))


def steamboat(m):
    def deck(length, width, z, height, colour, x=0.0, nose=0.22):
        w, half = width / 2, length / 2
        bow = [(half - nose, -w), (half - nose * 0.35, -w * 0.62), (half, 0), (half - nose * 0.35, w * 0.62), (half - nose, w)]
        m.prism([(-half, w), (-half, -w), *bow], height, colour, at=(x, 0, z), rot=(90, 0, 0), bevel=0.015)
    deck(1.1, 0.44, 0.08, 0.16, RED, x=0.05)
    deck(1.12, 0.47, 0.17, 0.04, CREAM, x=0.05)
    m.box((0, 0, 0.28), (0.72, 0.32, 0.2), WHITE, bevel=0.015, segments=1)
    deck(0.9, 0.44, 0.4, 0.045, BLUE, x=0.02, nose=0.14)
    m.box((-0.02, 0, 0.5), (0.54, 0.25, 0.17), WHITE, bevel=0.015, segments=1)
    deck(0.68, 0.35, 0.6, 0.045, BLUE, x=0, nose=0.1)
    m.box((0.02, 0, 0.69), (0.19, 0.18, 0.15), WHITE, bevel=0.015, segments=1)
    m.cyl((0.02, 0, 0.81), 0.17, 0.1, RED, top=0.02, sides=4, bevel=0.01, rot=(0, 0, 45))
    for x in (-0.27, -0.14, 0, 0.14, 0.27):
        m.box((x, -0.165, 0.29), (0.07, 0.02, 0.12), DARK, bevel=0)
    for x in (-0.18, -0.02, 0.14):
        m.box((x, -0.13, 0.51), (0.07, 0.02, 0.1), DARK, bevel=0)
    for y in (-0.12, 0.12):
        m.cyl((0.27, y, 0.76), 0.042, 0.6, DARK, sides=9, bevel=0)
        m.cyl((0.27, y, 1.08), 0.05, 0.09, GOLD, top=0.085, sides=9, bevel=0)
    # The paddle wheel at the stern
    m.cyl((-0.49, 0, 0.25), 0.1, 0.42, GOLD, sides=9, bevel=0, rot=(90, 0, 0))
    for i in range(8):
        a = 360 * i / 8
        m.box((-0.49 + 0.14 * math.cos(math.radians(a)), 0, 0.25 + 0.14 * math.sin(math.radians(a))), (0.19, 0.38, 0.035), RED, bevel=0, rot=(0, -a, 0))
    for y in (-0.2, 0.2):
        m.tube(ring(0.2, (-0.49, y, 0.25), 14), 0.022, RED, sides=4, closed=True)


def guitar(m):
    rough = [(0, 0.03), (0.17, 0.05), (0.3, 0.14), (0.35, 0.28), (0.31, 0.42), (0.225, 0.52), (0.215, 0.6), (0.26, 0.7), (0.25, 0.81), (0.16, 0.89), (0, 0.91)]
    outline = [rough[0]]
    for i in range(len(rough) - 1):
        a, b, c, d = rough[max(0, i - 1)], rough[i], rough[i + 1], rough[min(len(rough) - 1, i + 2)]
        outline.append(tuple((9 * (q + r) - p - s) / 16 for p, q, r, s in zip(a, b, c, d)))
        outline.append(c)
    body = outline + [(-x, z) for x, z in reversed(outline[1:-1])]
    small = [(x * 0.9, 0.47 + (z - 0.47) * 0.92) for x, z in body]

    def build():
        m.prism(body, 0.19, '#8a3f22', bevel=0.02)
        m.prism(small, 0.03, '#f0a23c', at=(0, -0.1, 0), bevel=0)
        m.cyl((0, -0.116, 0.58), 0.105, 0.02, CREAM, sides=16, bevel=0, rot=(90, 0, 0))
        m.cyl((0, -0.122, 0.58), 0.085, 0.02, DARK, sides=16, bevel=0, rot=(90, 0, 0))
        m.box((0, -0.125, 0.28), (0.25, 0.04, 0.055), DARK, bevel=0.01, segments=1)
        m.box((0, -0.1, 1.0), (0.1, 0.09, 0.72), '#5b2f22', bevel=0.012, segments=1)
        for z in (0.86, 0.98, 1.1, 1.22):
            m.box((0, -0.15, z), (0.1, 0.015, 0.018), GOLD, bevel=0)
        m.prism([(-0.065, 0), (0.065, 0), (0.115, 0.27), (0, 0.3), (-0.115, 0.27)], 0.08, '#8a3f22', at=(0, -0.09, 1.34), bevel=0.015)
        for z in (1.42, 1.5, 1.58):
            for x in (-1, 1):
                knob(m, (x * 0.135, -0.09, z), 0.034, WHITE)
        for x in (-0.025, 0.0, 0.025):
            m.box((x, -0.157, 0.82), (0.009, 0.01, 1.1), WHITE, bevel=0)
    m.cyl((0, 0.1, 0.05), 0.5, 0.1, RED, sides=20, bevel=0.02)
    m.cyl((0, 0.1, 0.105), 0.43, 0.02, GOLD, sides=20, bevel=0)
    lean(m, build, Matrix.Translation((0, -0.1, 0.1)) @ m.place((0, 0, 0), (-22, 0, 0)) @ m.place((0, 0, 0), (0, 7, 0)))
    m.tube([(0.0, 0.42, 0.1), (0, 0.24, 0.8)], 0.035, DARK, sides=9)


def balloon(m):
    stripes = (RED, GOLD, TEAL, WHITE, ORANGE, BLUE) * 2
    bag = m.lathe([(0.12, -0.52), (0.26, -0.3), (0.42, -0.04), (0.5, 0.2), (0.48, 0.42), (0.36, 0.6), (0.18, 0.7), (0, 0.73)], WHITE, sides=24)
    m.paint(bag, lambda c: stripes[int((math.atan2(c.y, c.x) + math.tau) / (math.tau / 12)) % 12] if c.z > -0.5 else DARK)
    for x in (-0.09, 0.09):
        for y in (-0.09, 0.09):
            m.box((x, y, -0.6), (0.016, 0.016, 0.2), DARK, bevel=0)
    m.box((0, 0, -0.76), (0.24, 0.24, 0.17), '#a4673a', bevel=0.03, segments=1)
    m.box((0, 0, -0.67), (0.27, 0.27, 0.04), '#6e4530', bevel=0.01, segments=1)


def silo(m):
    m.box((0, 0, 0.03), (1.0, 0.62, 0.06), '#cdb27a', bevel=0.02, segments=1)
    for x, h, r in ((-0.34, 0.86, 0.165), (-0.02, 0.86, 0.165)):
        m.cyl((x, -0.02, h / 2 + 0.05), r, h, '#dfe3e2', sides=16, bevel=0)
        for z in (0.3, 0.55, 0.8):
            m.cyl((x, -0.02, z), r + 0.012, 0.04, '#93a4ab', sides=16, bevel=0)
        m.lathe([(r + 0.02, 0), (r * 0.9, 0.08), (r * 0.5, 0.16), (0, 0.19)], RED, at=(x, -0.02, h + 0.05), sides=16)
    # The tall elevator house
    m.box((0.3, 0.02, 0.5), (0.32, 0.4, 0.9), '#b83a2a', bevel=0.02, segments=1)
    m.prism([(-0.21, 0), (0.21, 0), (0.21, 0.05), (0, 0.2), (-0.21, 0.05)], 0.48, CREAM, at=(0.3, 0.02, 0.93), bevel=0.015)
    m.box((0.3, 0.02, 1.16), (0.17, 0.22, 0.2), '#b83a2a', bevel=0.015, segments=1)
    m.prism([(-0.12, 0), (0.12, 0), (0.12, 0.04), (0, 0.12), (-0.12, 0.04)], 0.28, CREAM, at=(0.3, 0.02, 1.25), bevel=0.012)
    m.box((0.3, -0.185, 0.2), (0.16, 0.02, 0.26), CREAM, bevel=0)
    m.box((0.3, -0.185, 0.66), (0.1, 0.02, 0.12), CREAM, bevel=0)
    m.tube([(0.3, -0.02, 1.2), (-0.02, -0.02, 1.08), (-0.34, -0.02, 1.08)], 0.035, GOLD, sides=9)


def lighthouse(m):
    for x, y, r in ((0, 0, 0.36), (-0.22, -0.14, 0.2), (0.24, -0.1, 0.18), (0.1, 0.2, 0.2)):
        m.ball((x, y, 0.03), (r, r, r * 0.55), '#8d8780', detail=1)
    bands = [(0.215, 0.14), (0.2, 0.32), (0.182, 0.5), (0.164, 0.68), (0.148, 0.86), (0.132, 1.02)]
    body = m.lathe(bands, WHITE, sides=16)
    m.paint(body, lambda c: RED if (0.32 < c.z < 0.5 or 0.68 < c.z < 0.86) else None)
    m.cyl((0, 0, 1.04), 0.2, 0.06, DARK, sides=16, bevel=0.012)
    m.cyl((0, 0, 1.14), 0.105, 0.16, GLOW, sides=12, bevel=0)
    m.lathe([(0.17, 0), (0.16, 0.03), (0.08, 0.13), (0, 0.17)], RED, at=(0, 0, 1.21), sides=14)
    knob(m, (0, 0, 1.4), 0.035, GOLD)
    m.box((0, -0.205, 0.23), (0.09, 0.05, 0.16), '#9a6340', bevel=0, rot=(-5, 0, 0))
    m.box((0.26, 0.06, 0.2), (0.2, 0.18, 0.16), WHITE, bevel=0.015, segments=1)
    m.prism([(-0.12, 0), (0.12, 0), (0, 0.11)], 0.24, RED, at=(0.26, 0.06, 0.28), rot=(0, 0, 90), bevel=0.01)


BUILDERS = {
    'needle': needle, 'gate-bridge': gate_bridge, 'ferris-wheel': ferris_wheel, 'casino': casino, 'arch': arch,
    'statue': statue, 'skyscrapers': skyscrapers, 'capitol': capitol, 'oil-derrick': oil_derrick, 'rocket': rocket,
    'steamboat': steamboat, 'guitar': guitar, 'balloon': balloon, 'silo': silo, 'lighthouse': lighthouse,
}

if __name__ == '__main__':
    main({name: build if name == 'balloon' else shaded(build, 0.45) for name, build in BUILDERS.items()})
