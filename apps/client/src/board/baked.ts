// What the bake (art/board.py) wrote down in baked.json, with names and types.
// The pictures it talks about are in public/board/. No three.js here.
import data from './baked.json';
import type { WagonKind } from './berths.js';

/** One Prop: which model, where, and its colour if the model has a `tint` part. */
export interface Placement { model: string; x: number; y: number; z: number; size: number; heading: number; tint: string }

/** Every Prop that stands still, Stations too. */
export const placements: Placement[] = Object.entries(data.placements as Record<string, (number | string)[][]>).flatMap(([model, copies]) =>
  copies.map(([x, y, z, size, heading, tint]) => ({ model, x, y, z, size, heading, tint: tint ?? '#ffffff' }) as Placement));

/** What a picture from straight above shows, in Board units: [west, north, width, depth]. Its top left corner is the north-west one. */
export type FromAbove = readonly [west: number, north: number, width: number, depth: number];
export const GROUND_RECT = data.ground.rect as unknown as FromAbove;
export const TABLETOP_RECT = data.tabletop.rect as unknown as FromAbove;

/** Small pictures of one size in rows. All numbers are pixels of the sheet. */
export interface Sprites {
  /** Pixels for one Board unit. On the Photo, draw at `onPhoto(...).scale / unit` times this size. */
  unit: number;
  cell: readonly [width: number, height: number];
  /** The pixel in a cell where the base of the thing stands. */
  anchor: readonly [x: number, y: number];
  columns: number;
}

/**
 * trains.webp. The base of a Wagon is its wheels, so it stands at RAIL_TOP.
 * Its upper half shows every Wagon with a black coloured part, the lower half
 * (`white` pixels further down) with a white one. In linear light a Wagon in
 * the colour C is `black + C * (white - black)`; both have the same alpha.
 */
export const trainSprites = data.trains as unknown as Sprites & { headings: number; kinds: WagonKind[]; white: number };

/** The top left corner of a Wagon in the upper half of trains.webp. */
export function wagonCell(kind: WagonKind, heading: number): { x: number; y: number } {
  const { headings, kinds, columns, cell } = trainSprites;
  const turn = ((Math.round((heading / (2 * Math.PI)) * headings) % headings) + headings) % headings;
  const i = kinds.indexOf(kind) * headings + turn;
  return { x: (i % columns) * cell[0], y: Math.floor(i / columns) * cell[1] };
}

export type ExtraName = keyof typeof data.extras;
/** extras.webp: `y` is where the rows of each thing start, `frames` how many pictures it has. */
export const extraSprites = data.extras as unknown as Record<ExtraName, Sprites & { y: number; frames: number }>;

/** The top left corner of picture number `frame` in extras.webp. */
export function extraCell(name: ExtraName, frame = 0): { x: number; y: number } {
  const { y, columns, cell } = extraSprites[name];
  return { x: (frame % columns) * cell[0], y: y + Math.floor(frame / columns) * cell[1] };
}
