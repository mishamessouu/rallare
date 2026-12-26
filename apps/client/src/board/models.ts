// Loads the clay models of the Kit (art/README.md) once, all at the same time.
// A model that does not arrive comes back as null: the Board goes on without it, and the next Board asks again.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** `clay` keeps its own colours. `tint` is white, and the Board colours each copy. */
export interface Model { clay: T.BufferGeometry | null; tint: T.BufferGeometry | null }
export type Models = ReadonlyMap<string, Model>;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<Model | null>>();

/** gltfpack stores small integers and a node transform. Plain floats are easier to merge and instance. */
function plain(mesh: T.Mesh): T.BufferGeometry {
  const from = mesh.geometry as T.BufferGeometry;
  const to = new T.BufferGeometry();
  const count = from.attributes.position!.count;
  const read = (source: T.BufferAttribute | T.InterleavedBufferAttribute | undefined, fallback: number) => {
    const out = new Float32Array(count * 3).fill(fallback);
    if (source) for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = source.getComponent(i, k);
    return new T.BufferAttribute(out, 3);
  };
  const colour = Object.keys(from.attributes).find((name) => name.startsWith('color'));
  to.setAttribute('position', read(from.attributes.position as T.BufferAttribute, 0));
  to.setAttribute('normal', read(from.attributes.normal as T.BufferAttribute, 0));
  to.setAttribute('color', read(colour ? from.attributes[colour] as T.BufferAttribute : undefined, 1));
  to.setIndex(from.index ? [...from.index.array] : [...Array(count).keys()]);
  mesh.updateWorldMatrix(true, false);
  to.applyMatrix4(mesh.matrixWorld);
  to.normalizeNormals();
  return to;
}

/** Asks up to three times: one bad moment of the network must not cost a model. */
async function fetched(url: string) {
  for (const pause of [400, 1500]) {
    try { return await loader.loadAsync(url); } catch { await new Promise((done) => setTimeout(done, pause)); }
  }
  return loader.loadAsync(url);
}

function load(name: string): Promise<Model | null> {
  let model = cache.get(name);
  if (!model) {
    model = fetched(`${import.meta.env.BASE_URL}models/${name}.glb`).then((gltf) => {
      const parts: Record<'clay' | 'tint', T.BufferGeometry[]> = { clay: [], tint: [] };
      gltf.scene.traverse((node) => {
        const mesh = node as T.Mesh;
        if (!mesh.isMesh) return;
        const tint = [mesh.name, mesh.parent?.name, (mesh.material as T.Material).name].includes('tint');
        parts[tint ? 'tint' : 'clay'].push(plain(mesh));
      });
      const join = (list: T.BufferGeometry[]) => (list.length > 1 ? mergeGeometries(list) : list[0] ?? null);
      return { clay: join(parts.clay), tint: join(parts.tint) };
    }).catch(() => { cache.delete(name); return null; });
    cache.set(name, model);
  }
  return model;
}

export async function loadModels(names: Iterable<string>): Promise<Models> {
  const loaded = await Promise.all([...new Set(names)].map(async (name) => [name, await load(name)] as const));
  return new Map(loaded.filter((pair): pair is readonly [string, Model] => pair[1] !== null));
}

/** Gives a simple shape one colour in its vertices, as the clay material wants. */
export function painted(geometry: T.BufferGeometry, colour: string): T.BufferGeometry {
  const c = new T.Color(colour);
  const n = geometry.attributes.position!.count;
  geometry.deleteAttribute('uv');
  geometry.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return geometry;
}

export interface Copy { matrix: T.Matrix4; tint: T.Color }

/** Bakes copies of models into one mesh: one draw call for everything that stands still and has few copies. */
export function bake(copies: { model: Model; copy: Copy }[]): T.BufferGeometry | null {
  const parts: T.BufferGeometry[] = [];
  for (const { model, copy } of copies) {
    for (const kind of ['clay', 'tint'] as const) {
      const part = model[kind]?.clone().applyMatrix4(copy.matrix);
      if (!part) continue;
      if (kind === 'tint') {
        const colour = part.attributes.color!;
        for (let i = 0; i < colour.count; i++) colour.setXYZ(i, colour.getX(i) * copy.tint.r, colour.getY(i) * copy.tint.g, colour.getZ(i) * copy.tint.b);
      }
      parts.push(part);
    }
  }
  return parts.length > 0 ? mergeGeometries(parts) : null;
}

/** Many copies of one geometry. `tint` colours each copy; clay keeps its own colours. */
export function copiesOf(geometry: T.BufferGeometry, material: T.Material, capacity: number): T.InstancedMesh {
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
