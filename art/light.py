"""Makes a model light for the Board: takes away every triangle that no Player can see, and bakes the soft
shade of corners and of the ground into the vertex colours. `clay.py` calls it when it saves a light model."""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

FACE_SOUTH = {
    'station', 'station-adobe', 'station-port', 'station-grand', 'house', 'townhouse', 'adobe-house', 'tower', 'warehouse',
    'needle', 'ferris-wheel', 'casino', 'arch', 'statue', 'skyscrapers', 'capitol', 'oil-derrick', 'rocket', 'steamboat',
    'guitar', 'silo', 'lighthouse', 'mesa', 'mountain', 'mountain-small', 'wheat', 'barn', 'windmill',
}
"""These always look south (content.ts, world.ts) and the camera never goes round to the north: their backs go."""
IN_THE_AIR = {'balloon', 'cloud', 'windmill-blades'}
"""No ground below them."""

REACH = 0.55
"""Things further away than this give no shade. Bigger for the big things on the Table."""
DARK = 0.62
"""How much of the light the deepest corner loses."""
DARK_TRACK = 0.3
"""A Track must show its Route colour, and its pale ballast tells it from the land."""
WARM = np.array([0.80, 1.0, 1.14])
"""Shade takes less red than blue: clay lights its own corners."""

THIN = 0.031
"""The edge of a flat thing, like a window on a wall, goes when it is narrower than this: it is less than a pixel."""

SUB = 4  # each triangle is looked at in 16 places


def _spots():
    """The middles of the 16 small triangles in a triangle, as weights of its three corners."""
    out = []
    for i in range(SUB):
        for j in range(SUB - i):
            a, b = i + 1 / 3, j + 1 / 3
            out.append((a, b, SUB - a - b))
            if i + j < SUB - 1:
                a, b = i + 2 / 3, j + 2 / 3
                out.append((a, b, SUB - a - b))
    return np.array(out) / SUB


def _rim(count=12):
    """Places just inside the three edges: of a long triangle often only a sliver shows."""
    out = []
    for i in range(count):
        t = (i + 0.5) / count
        for k in range(3):
            w = np.full(3, 0.02)
            w[k], w[(k + 1) % 3] = 0.98 * t + 0.01 * (1 - t), 0.98 * (1 - t) + 0.01 * t
            out.append(w / w.sum())
    return np.array(out)


def _views(name):
    """Directions to the camera: 20 degrees above the horizon to straight above."""
    half = 88 if name in FACE_SOUTH else 180
    out = [Vector((0, 0, 1))]
    for up in (20, 31, 43, 57, 73):
        for turn in range(-half, half, 22):
            a, e = math.radians(turn - 90), math.radians(up)
            out.append(Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))))
    return out


def _dome(count=72):
    """Directions spread over the upper half of a ball, more of them near the top, as light falls on a surface."""
    out = []
    for i in range(count):
        r, a = math.sqrt((i + 0.5) / count), i * math.pi * (3 - math.sqrt(5))
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    return np.array(out)


def _edges(mesh):
    """Which sides are only the narrow edge of a flat thing: along it runs a side, square to it, more than twice as wide."""
    def length(key):
        return (mesh.vertices[key[0]].co - mesh.vertices[key[1]].co).length
    long = [max(length(key) for key in f.edge_keys) for f in mesh.polygons]
    wide = [f.area / max(1e-9, long[f.index]) for f in mesh.polygons]
    beside = {}
    for f in mesh.polygons:
        for key in f.edge_keys:
            beside.setdefault(key, []).append(f.index)
    return np.array([len(f.vertices) > 3 and wide[f.index] < THIN and any(
        wide[o] > 2 * wide[f.index] and abs(mesh.polygons[o].normal.dot(f.normal)) < 0.2
        for key in f.edge_keys if length(key) > 0.9 * long[f.index] for o in beside[key]) for f in mesh.polygons])


class _Part:
    """The triangles of one object as arrays."""

    def __init__(self, ob):
        mesh = ob.data
        mesh.calc_loop_triangles()
        n = len(mesh.loop_triangles)
        co = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get('co', co)
        self.verts = co.reshape(-1, 3)
        self.tris = np.empty(n * 3, int)
        mesh.loop_triangles.foreach_get('vertices', self.tris)
        self.tris = self.tris.reshape(-1, 3)
        loops = np.empty(n * 3, int)
        mesh.loop_triangles.foreach_get('loops', loops)
        layer = mesh.color_attributes['Color']
        colour = np.empty(len(layer.data) * 4)
        layer.data.foreach_get('color', colour)
        self.colour = colour.reshape(-1, 4)[loops].reshape(-1, 3, 4)
        p = self.verts[self.tris]
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        self.area = np.linalg.norm(cross, axis=1) / 2
        self.normal = cross / np.maximum(self.area[:, None] * 2, 1e-12)
        sheet = np.empty(n, int)
        mesh.loop_triangles.foreach_get('polygon_index', sheet)
        self.thin = _edges(mesh)[sheet]
        lump = mesh.attributes.get('lump')
        self.lump = np.array([lump is not None and lump.data[f].value for f in range(len(mesh.polygons))])[sheet]
        self.corner = self._round(p)

    def _round(self, p):
        """One normal for each corner of each triangle. Large faces count more, so a small bevel makes a flat
        side look soft at its edge and leaves it flat. Edges sharper than 62 degrees stay hard, except on a lump of clay."""
        around = {}
        for t, tri in enumerate(self.tris):
            for v in tri:
                around.setdefault(v, []).append(t)
        out = np.empty((len(self.tris), 3, 3))
        for t, tri in enumerate(self.tris):
            for k, v in enumerate(tri):
                near = around[v] if self.lump[t] else [o for o in around[v] if self.normal[o] @ self.normal[t] > math.cos(math.radians(62))] or [t]
                total = (self.normal[near] * self.area[near][:, None]).sum(axis=0)
                out[t, k] = total / max(np.linalg.norm(total), 1e-12)
        return out


def lighten(objects, name):
    size = max(max(ob.dimensions) for ob in objects)
    reach = REACH * max(1, size / 2)
    parts = [_Part(ob) for ob in objects]
    # Everything that stands in the way, seen from both sides.
    verts, faces = [], []
    for part in parts:
        base = len(verts)
        verts += [Vector(v) for v in part.verts]
        faces += [tuple(int(i) + base for i in t) for t in part.tris]
    if name not in IN_THE_AIR:
        base, far = len(verts), size * 20
        verts += [Vector(p) for p in ((-far, -far, 0), (far, -far, 0), (far, far, 0), (-far, far, 0))]
        faces += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
    tree = BVHTree.FromPolygons(verts, faces)
    spots, rim, views, dome = _spots(), _rim(), _views(name), _dome()
    lift = 0.0015 * max(1, size)

    def shows(at, normal):
        return any(v.dot(normal) > 0.03 and tree.ray_cast(at, v)[0] is None for v in views)

    for ob, part in zip(objects, parts):
        corners = part.verts[part.tris]
        points = np.einsum('sk,tkx->tsx', spots, corners) + part.normal[:, None] * lift
        seen = np.zeros(points.shape[:2], bool)
        open_ = np.zeros(points.shape[:2])
        for t, n in enumerate(part.normal):
            for s, p in enumerate(points[t]):
                seen[t, s] = shows(Vector(p), Vector(n))
        keep = ~part.thin & (part.area > 1e-7)
        for t in np.flatnonzero(keep & ~seen.any(axis=1)):
            keep[t] = any(shows(Vector(p), Vector(part.normal[t])) for p in rim @ corners[t] + part.normal[t] * lift)
        for t in np.flatnonzero(keep):
            turn = np.array(Vector((0, 0, 1)).rotation_difference(Vector(part.normal[t])).to_matrix())
            rays = [Vector(r) for r in dome @ turn.T]
            for s, p in enumerate(points[t]):
                at, shut = Vector(p), 0.0
                for ray in rays:
                    far = tree.ray_cast(at, ray, reach)[3]
                    if far is not None:
                        shut += (1 - far / reach) ** 1.5
                open_[t, s] = 1 - shut / len(rays)
        light = _fit(part, keep, spots, open_, seen)
        shade = (1 - (DARK_TRACK if name == 'track' else DARK) * (1 - light))[..., None] ** WARM
        colour = part.colour[keep].copy()
        colour[..., :3] *= shade
        _rebuild(ob, part, keep, colour)
    return objects


def _fit(part, keep, spots, values, seen):
    """The corner values that, spread over the triangles, come closest to what every spot measured.
    Spots that nobody sees hardly count, so a wall does not turn black because its top is inside the roof."""
    ids, index = {}, []
    for t in np.flatnonzero(keep):
        for k in range(3):
            key = (part.tris[t, k], *np.round(part.corner[t, k], 2))
            index.append(ids.setdefault(key, len(ids)))
    index = np.array(index).reshape(-1, 3)
    n = len(ids)
    left, right = np.zeros((n, n)), np.zeros(n)
    mean, heavy = np.zeros(n), np.zeros(n)
    for row, t in zip(index, np.flatnonzero(keep)):
        for s, w in enumerate(spots):
            weight = part.area[t] * (1.0 if seen[t, s] else 0.02)
            left[np.ix_(row, row)] += weight * np.outer(w, w)
            right[row] += weight * w * values[t, s]
            mean[row] += weight * w * values[t, s]
            heavy[row] += weight * w
    mean /= np.maximum(heavy, 1e-12)
    pull = 0.05 * heavy + 1e-9
    out = np.linalg.solve(left + np.diag(pull), right + pull * mean)
    return np.clip(out, 0, 1)[index]


def _rebuild(ob, part, keep, colour):
    """Puts the triangles that are left back into the object."""
    tris, normals = part.tris[keep], part.corner[keep]
    used, tris = np.unique(tris, return_inverse=True)
    mesh = bpy.data.meshes.new(ob.name)
    mesh.from_pydata(part.verts[used].tolist(), [], tris.reshape(-1, 3).tolist())
    layer = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    layer.data.foreach_set('color', colour.reshape(-1))
    mesh.color_attributes.active_color_index = mesh.color_attributes.render_color_index = 0
    mesh.materials.append(ob.data.materials[0])
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.normals_split_custom_set(normals.reshape(-1, 3).tolist())
    ob.data = mesh
    mesh.name = ob.name
