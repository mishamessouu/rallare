// Loads the clay models of the Kit (art/README.md) once, all at the same time.
// A model that does not arrive comes back as null: the Board goes on without it, and the next Board asks again.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clay } from './materials.js';

/** One mesh for each model. The fourth number of `paint` is 1 where the Board colours each copy (the `tint` part), else 0. */
export type Models = ReadonlyMap<string, T.BufferGeometry>;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<T.BufferGeometry | null>>();

/** gltfpack stores small integers and a node transform. Plain floats are easier to merge and instance. */
function plain(mesh: T.Mesh, tinted: boolean): T.BufferGeometry {
  const from = mesh.geometry as T.BufferGeometry;
  const to = new T.BufferGeometry();
  const count = from.attributes.position!.count;
  const read = (source: T.BufferAttribute | T.InterleavedBufferAttribute | undefined, size: number, rest: number) => {
    const out = new Float32Array(count * size).fill(rest);
    if (source) for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) out[i * size + k] = source.getComponent(i, k);
    return new T.BufferAttribute(out, size);
  };
  const colour = Object.keys(from.attributes).find((name) => name.startsWith('color'));
  to.setAttribute('position', read(from.attributes.position as T.BufferAttribute, 3, 0));
  to.setAttribute('normal', read(from.attributes.normal as T.BufferAttribute, 3, 0));
  const paint = read(colour ? from.attributes[colour] as T.BufferAttribute : undefined, 4, 1);
  for (let i = 0; i < count; i++) paint.setW(i, tinted ? 1 : 0);
  to.setAttribute('paint', paint);
  to.setIndex(from.index ? [...from.index.array] : [...Array(count).keys()]);
  mesh.updateWorldMatrix(true, false);
  to.applyMatrix4(mesh.matrixWorld);
  to.normalizeNormals();
  return to;
}

async function retry<V>(ask: () => Promise<V>): Promise<V> {
  for (const pause of [400, 1500]) {
    try { return await ask(); } catch { await new Promise((done) => setTimeout(done, pause)); }
  }
  return ask();
}

/** A file of `public/`. Asks up to three times: one bad moment of the network must not cost a model. */
const url = (file: string) => import.meta.env.BASE_URL + file;
export const loadGltf = (file: string) => retry(() => loader.loadAsync(url(file)));
export async function loadPicture(file: string): Promise<T.Texture> {
  const map = await retry(() => new T.TextureLoader().loadAsync(url(file)));
  // The first row of the picture is the north. It goes to the screen as it is, so no colour space.
  map.flipY = false;
  map.anisotropy = 8;
  return map;
}

function load(name: string): Promise<T.BufferGeometry | null> {
  let model = cache.get(name);
  if (!model) {
    model = loadGltf(`models/${name}.glb`).then((gltf) => {
      const parts: T.BufferGeometry[] = [];
      gltf.scene.traverse((node) => {
        const mesh = node as T.Mesh;
        if (mesh.isMesh) parts.push(plain(mesh, [mesh.name, mesh.parent?.name, (mesh.material as T.Material).name].includes('tint')));
      });
      return mergeGeometries(parts);
    }).catch(() => { cache.delete(name); return null; });
    cache.set(name, model);
  }
  return model;
}

export async function loadModels(names: Iterable<string>): Promise<Models> {
  const loaded = await Promise.all([...new Set(names)].map(async (name) => [name, await load(name)] as const));
  return new Map(loaded.filter((pair): pair is readonly [string, T.BufferGeometry] => pair[1] !== null));
}

/** Gives a simple shape one colour in its points, as the clay wants. With `tinted` the Board colours each copy. */
export function painted(shape: T.BufferGeometry, colour = '#ffffff', tinted = false): T.BufferGeometry {
  const geometry = shape.index ? shape : shape.setIndex([...Array(shape.attributes.position!.count).keys()]);
  const c = new T.Color(colour);
  geometry.deleteAttribute('uv');
  geometry.setAttribute('paint', new T.Float32BufferAttribute(Array.from({ length: geometry.attributes.position!.count }, () => [c.r, c.g, c.b, tinted ? 1 : 0]).flat(), 4));
  return geometry;
}

/** Bakes copies of models into one mesh: one draw call for many things that stand still. */
export function bake(copies: { model: T.BufferGeometry; matrix: T.Matrix4; tint: T.Color }[]): T.Mesh {
  return new T.Mesh(mergeGeometries(copies.map(({ model, matrix, tint }) => {
    const part = model.clone().applyMatrix4(matrix);
    const paint = part.attributes.paint!;
    for (let i = 0; i < paint.count; i++) if (paint.getW(i) > 0) paint.setXYZ(i, paint.getX(i) * tint.r, paint.getY(i) * tint.g, paint.getZ(i) * tint.b);
    return part;
  })), clay);
}

/** Many copies of one geometry, each with its own place and colour. */
export function copiesOf(geometry: T.BufferGeometry, capacity: number, material: T.Material = clay): T.InstancedMesh {
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
  mesh.frustumCulled = false;
  return mesh;
}

/** Writes one copy. The graphics card hears about it only when something is new. */
export function place(mesh: T.InstancedMesh, i: number, matrix: T.Matrix4, colour?: T.Color): void {
  write(mesh.instanceMatrix, i, matrix.elements);
  if (colour) write(mesh.instanceColor!, i, [colour.r, colour.g, colour.b]);
}

function write(to: T.InstancedBufferAttribute, i: number, numbers: ArrayLike<number>): void {
  const start = i * to.itemSize;
  for (let k = 0; k < to.itemSize; k++) {
    const n = Math.fround(numbers[k]!);
    if (to.array[start + k] === n) continue;
    to.array[start + k] = n;
    to.needsUpdate = true;
  }
}
