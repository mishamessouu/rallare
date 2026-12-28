// Loads the clay models of the Kit (art/README.md) once, all at the same time.
// If one does not arrive, all of it fails: the Photo board takes over, and the next 3D board asks again.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clay } from './materials.js';
import { retry } from './retry.js';

/** One mesh for each model. The fourth number of `paint` is 1 where the Board colours each copy (the `tint` part), else 0. */
export type Models = ReadonlyMap<string, T.BufferGeometry>;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<T.BufferGeometry>>();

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
  to.setIndex(from.index ? from.index.clone() : [...Array(count).keys()]);
  mesh.updateWorldMatrix(true, false);
  to.applyMatrix4(mesh.matrixWorld);
  to.normalizeNormals();
  return to;
}

/** A file of `public/`. */
const url = (file: string) => import.meta.env.BASE_URL + file;
export const loadGltf = (file: string) => retry(() => loader.loadAsync(url(file)));
export async function loadPicture(file: string): Promise<T.Texture> {
  // The browser unpacks it beside the page. An <img> would stop the page when the graphics card takes it.
  const image = await retry(() => new T.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(url(file)));
  const map = new T.Texture(image);
  // The first row of the picture is the north. It goes to the screen as it is, so no colour space.
  map.flipY = false;
  map.needsUpdate = true;
  map.anisotropy = 8;
  return map;
}

function load(name: string): Promise<T.BufferGeometry> {
  let model = cache.get(name);
  if (!model) {
    model = loadGltf(`models/${name}.glb`).then((gltf) => {
      const parts: T.BufferGeometry[] = [];
      gltf.scene.traverse((node) => {
        const mesh = node as T.Mesh;
        if (mesh.isMesh) parts.push(plain(mesh, [mesh.name, mesh.parent?.name, (mesh.material as T.Material).name].includes('tint')));
      });
      return mergeGeometries(parts);
    }).catch((error: unknown) => { cache.delete(name); throw error; });
    cache.set(name, model);
  }
  return model;
}

export async function loadModels(names: Iterable<string>): Promise<Models> {
  return new Map(await Promise.all([...new Set(names)].map(async (name) => [name, await load(name)] as const)));
}

/** Gives a simple shape one colour in its points, as the clay wants. With `tinted` the Board colours each copy. */
export function painted(shape: T.BufferGeometry, colour = '#ffffff', tinted = false): T.BufferGeometry {
  const geometry = shape.index ? shape : shape.setIndex([...Array(shape.attributes.position!.count).keys()]);
  const c = new T.Color(colour);
  geometry.deleteAttribute('uv');
  geometry.setAttribute('paint', new T.Float32BufferAttribute(Array.from({ length: geometry.attributes.position!.count }, () => [c.r, c.g, c.b, tinted ? 1 : 0]).flat(), 4));
  return geometry;
}

/** Bakes copies of models into one mesh: one draw call for many things that stand still. Written straight into the buffers, because it runs while the page opens. */
export function bake(copies: { model: T.BufferGeometry; matrix: T.Matrix4; tint: T.Color }[]): T.Mesh {
  const points = copies.reduce((n, { model }) => n + model.attributes.position!.count, 0);
  const position = new Float32Array(points * 3);
  const normal = new Float32Array(points * 3);
  const paint = new Float32Array(points * 4);
  const index = new Uint32Array(copies.reduce((n, { model }) => n + model.index!.count, 0));
  let point = 0;
  let corner = 0;
  for (const { model, matrix: { elements: m }, tint } of copies) {
    const [at, up, from] = (['position', 'normal', 'paint'] as const).map((name) => model.attributes[name]!.array);
    for (const i of model.index!.array) index[corner++] = point + i;
    for (let i = 0; i < model.attributes.position!.count; i++, point++) {
      const [x, y, z, nx, ny, nz] = [at![i * 3]!, at![i * 3 + 1]!, at![i * 3 + 2]!, up![i * 3]!, up![i * 3 + 1]!, up![i * 3 + 2]!];
      for (let k = 0; k < 3; k++) {
        position[point * 3 + k] = m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!;
        // Every copy keeps its shape, so its normals only turn. The clay makes them 1 long.
        normal[point * 3 + k] = m[k]! * nx + m[k + 4]! * ny + m[k + 8]! * nz;
      }
      const own = from![i * 4 + 3]!;
      paint.set([from![i * 4]! * (own ? tint.r : 1), from![i * 4 + 1]! * (own ? tint.g : 1), from![i * 4 + 2]! * (own ? tint.b : 1), own], point * 4);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  geometry.setAttribute('paint', new T.BufferAttribute(paint, 4));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return new T.Mesh(geometry, clay);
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
