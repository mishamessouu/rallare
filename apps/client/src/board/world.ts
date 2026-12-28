// Everything on the Table that no Player changes: the Table, the board with its
// land and sea, the Stations and the Props. The bake (art/board.py) decided
// where they stand and lit the ground. Things that move by themselves are in `life.ts`.
import * as T from 'three';
import type { GameMap } from '@rallare/engine';
import { GROUND_RECT, placements, TABLETOP_RECT, type Placement } from './baked.js';
import { TABLE_TOP, tableProps } from './content.js';
import { layOut, type Layout } from './layout.js';
import { ownLight, picture } from './materials.js';
import { bake, loadGltf, loadPicture, type Models } from './models.js';
import { makeSea } from './sea.js';

export interface World extends Layout {
  group: T.Group;
  /** Every model name that stands still on the Board, except the Tracks. */
  models: string[];
  /** Puts the ground and the loaded models on the Board. */
  dress(ground: Ground, models: Models): void;
}

const onTable = tableProps.map((p): Placement => ({ ...p, y: TABLE_TOP, tint: p.tint ?? '#ffffff' }));

export function buildWorld(map: GameMap): World {
  const group = new T.Group();

  function dress(ground: Ground, models: Models): void {
    group.add(...ground);
    // Neighbours share a mesh, so a close look draws only the part that it shows.
    const parts = new Map<string, Parameters<typeof bake>[0]>();
    const add = (part: string, p: Placement) => {
      if (!parts.has(part)) parts.set(part, []);
      parts.get(part)!.push({ model: models.get(p.model)!, matrix: matrixOf(p), tint: new T.Color(p.tint) });
    };
    for (const p of placements) add(`${Math.floor((p.x + 30) / 20)} ${p.z > 1 ? 'south' : 'north'}`, p);
    for (const p of onTable) add('table', p);
    for (const copies of parts.values()) group.add(bake(copies));
  }

  return { ...layOut(map), group, models: [...new Set([...placements, ...onTable].map((p) => p.model))], dress };
}

function matrixOf(p: Placement): T.Matrix4 {
  return new T.Matrix4().makeRotationY(-p.heading).scale(new T.Vector3(p.size, p.size, p.size)).setPosition(p.x, p.y, p.z);
}

type Ground = T.Object3D[];

/** The Table, the tray, the land and the sea, all with their light in them. */
export async function loadGround(): Promise<Ground> {
  const [gltf, ground, tabletop] = await Promise.all([loadGltf('board/ground.glb'), loadPicture('board/ground.webp'), loadPicture('board/tabletop.webp')]);
  gltf.scene.updateMatrixWorld();
  const part = (name: string, material: T.Material) => {
    const mesh = new T.Mesh((gltf.scene.getObjectByName(name)!.children[0] as T.Mesh).geometry, material);
    gltf.scene.getObjectByName(name)!.children[0]!.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    return mesh;
  };
  const sides = part('sides', ownLight);
  sides.geometry.setAttribute('paint', sides.geometry.attributes.color!);
  // Much bigger than its picture: the wood goes on in the mirror, so no seam shows.
  tabletop.wrapS = tabletop.wrapT = T.MirroredRepeatWrapping;
  const table = new T.Mesh(new T.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, TABLE_TOP, 0), picture(tabletop, TABLETOP_RECT));
  return [table, sides, part('land', picture(ground, GROUND_RECT)), makeSea(ground)];
}
