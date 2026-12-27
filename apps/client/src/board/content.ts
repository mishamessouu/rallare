// The content of the Claytable Look: what stands where, and its colours. Data
// only. The models come from art/ (art/README.md). CONTENT.md says how to add to it.
import type { CityId, RouteColor } from '@rallare/engine';

/** Surface heights: land top, sea and table. */
export const LAND_TOP = 0.53;
/** The top of the rails, where wheels stand. */
export const RAIL_TOP = LAND_TOP + 0.13;
export const SEA = -0.95;
export const TABLE_TOP = -3.34;
/** The height of a Slot's top face, where the pointer picks a Track. */
export const SLOT_TOP = LAND_TOP + 0.16;

/** The clay colour of each Route colour. Grey stays a plain grey, so it never reads as white. */
export const ROUTE_CLAY: Record<RouteColor, string> = {
  red: '#e0261f',
  orange: '#ff8a12',
  yellow: '#ffd21c',
  green: '#23a845',
  blue: '#1f66e0',
  purple: '#8a3fd1',
  black: '#26242a',
  white: '#fffdf6',
  grey: '#8f9296',
};

/**
 * The clay of a Seat colour on the Board, where the bare colour is lost: copper
 * on desert, sleepers and wood, lime on meadow. The warm sun makes up the difference.
 */
const SEAT_CLAY: Record<string, string> = { '#8b5a2b': '#85301c', '#8cc63f': '#9be01e' };
/** The clay of a Seat colour, for everything that is a train. */
export const seatClay = (colour = '#888888') => SEAT_CLAY[colour] ?? colour;

export interface Landmark {
  model: string;
  city: CityId;
  /** Where it wants to stand, from the Station. On land it moves to the nearest free place. */
  dx: number;
  dz: number;
  size?: number;
  heading?: number;
  /** Stands in the sea, exactly at its place. */
  sea?: boolean;
  /** About how tall it is, so it never hides a Track behind it. */
  tall?: number;
}

export const landmarks: Landmark[] = [
  { model: 'needle', city: 'seattle', dx: 1.3, dz: -0.7, size: 1.3, tall: 1.8 },
  { model: 'gate-bridge', city: 'san-francisco', dx: -1.65, dz: -0.5, sea: true, size: 1.4, heading: -1.1 },
  { model: 'ferris-wheel', city: 'los-angeles', dx: -1.75, dz: 0.75, sea: true, size: 1.5, heading: 0.35 },
  { model: 'casino', city: 'las-vegas', dx: 0.2, dz: -1.2, size: 1.3, tall: 1.2 },
  { model: 'arch', city: 'st-louis', dx: -0.9, dz: 1.0, size: 1.4, tall: 1.3 },
  { model: 'statue', city: 'new-york', dx: 1.9, dz: 1.0, size: 1.5, sea: true },
  { model: 'skyscrapers', city: 'chicago', dx: -0.6, dz: -1.2, size: 1.3, tall: 1.6 },
  { model: 'capitol', city: 'washington', dx: -1.3, dz: 0.3, size: 1.3, tall: 1.1 },
  { model: 'oil-derrick', city: 'houston', dx: -1.5, dz: 0.6, size: 1.2, tall: 1.5 },
  { model: 'oil-derrick', city: 'oklahoma-city', dx: -1.6, dz: 1.6, size: 0.85, tall: 1.4 },
  { model: 'rocket', city: 'miami', dx: 0.1, dz: -3.2, size: 1.3, tall: 1.6 },
  { model: 'steamboat', city: 'new-orleans', dx: -1.6, dz: 2.7, sea: true, size: 1.5, heading: -0.15 },
  { model: 'guitar', city: 'nashville', dx: 0.9, dz: -1.1, size: 1.3, tall: 1.2 },
  { model: 'silo', city: 'fargo', dx: -1.2, dz: 0.4, tall: 1.2 },
  { model: 'silo', city: 'omaha', dx: -1.4, dz: -1.0, tall: 1.2 },
  { model: 'barn', city: 'omaha', dx: -2.3, dz: -1.0, heading: 0.35 },
  { model: 'lighthouse', city: 'boston', dx: 2.3, dz: 0.55, sea: true, size: 1.25 },
  { model: 'lighthouse', city: 'san-francisco', dx: -2.2, dz: 3.3, sea: true, size: 0.9 },
  { model: 'lighthouse', city: 'miami', dx: 1.9, dz: 1.8, sea: true, size: 0.9 },
];

/** Cities with their own kind of Station and houses round it. The rest get the plain ones. */
export const cityStyle: { station: string; houses: string[]; cities: CityId[] }[] = [
  { station: 'station-grand', houses: ['tower', 'tower', 'townhouse'], cities: ['new-york', 'chicago', 'washington', 'los-angeles', 'denver', 'atlanta', 'dallas'] },
  { station: 'station-port', houses: ['warehouse', 'townhouse', 'house'], cities: ['seattle', 'san-francisco', 'san-diego', 'houston', 'new-orleans', 'tampa', 'miami', 'boston'] },
  { station: 'station-adobe', houses: ['adobe-house', 'adobe-house', 'adobe-house'], cities: ['phoenix', 'albuquerque', 'las-vegas'] },
];
export const plainStyle = { station: 'station', houses: ['house', 'townhouse', 'house'] };

export interface Growth {
  model: string;
  /** Its share of what grows here. */
  share: number;
  size: [number, number];
  /** Radius and height at size 1, to keep Tracks free and in sight. */
  radius: number;
  tall: number;
  tints?: string[];
  /** How many stand together. */
  group?: [number, number];
}

const LEAF = ['#4f9a4c', '#6fae4a', '#3f8a55', '#86b84f'];
const AUTUMN = ['#d9862f', '#c9632c', '#e0a838', '#7f9f45', '#b94f2c'];
const NEEDLE = ['#2c6e55', '#37805a', '#23604f', '#4a8c5c'];

const tree: Growth = { model: 'tree', share: 3, size: [0.75, 1.15], radius: 0.36, tall: 0.95, tints: LEAF, group: [3, 7] };
const tallTree: Growth = { model: 'tree-tall', share: 1, size: [0.75, 1.1], radius: 0.32, tall: 1.2, tints: LEAF, group: [2, 4] };
const pine: Growth = { model: 'pine', share: 4, size: [0.75, 1.25], radius: 0.32, tall: 1.15, tints: NEEDLE, group: [3, 8] };
const bush: Growth = { model: 'bush', share: 1, size: [0.7, 1.1], radius: 0.25, tall: 0.35, tints: ['#8fa552', '#a89a55', '#6f9a4c'], group: [2, 4] };
const rock: Growth = { model: 'rock', share: 0.6, size: [0.6, 1.1], radius: 0.3, tall: 0.35, group: [1, 3] };
const palm: Growth = { model: 'palm', share: 4, size: [0.8, 1.15], radius: 0.34, tall: 1.1, group: [2, 4] };

/**
 * What grows in each kind of Terrain region, and how many tries the scatter
 * makes. The big plants (mountains, mesas, barns) get every `big`th try first.
 */
export const growth: Record<string, { tries: number; big: number; plants: Growth[] }> = {
  mountains: {
    tries: 170,
    big: 2,
    plants: [
      { model: 'mountain', share: 3, size: [0.8, 1.15], radius: 0.95, tall: 1.6 },
      { model: 'mountain-small', share: 3, size: [0.8, 1.2], radius: 0.6, tall: 0.95, group: [1, 2] },
      pine, rock,
    ],
  },
  hills: {
    tries: 100,
    big: 4,
    plants: [
      { model: 'mountain-small', share: 0.8, size: [0.7, 0.95], radius: 0.6, tall: 0.9 },
      { ...tree, tints: AUTUMN, share: 4 }, { ...tallTree, tints: AUTUMN }, { ...pine, share: 1 },
    ],
  },
  desert: {
    tries: 90,
    big: 5,
    plants: [
      { model: 'mesa', share: 2.2, size: [0.75, 1.1], radius: 0.8, tall: 0.95 },
      { model: 'cactus', share: 4, size: [0.8, 1.2], radius: 0.25, tall: 0.85, group: [2, 4] },
      { ...bush, tints: ['#a79a58', '#b8a468'] }, rock,
    ],
  },
  plains: {
    tries: 62,
    big: 18,
    plants: [
      { model: 'wheat', share: 3.4, size: [0.85, 1.15], radius: 0.42, tall: 0.35, group: [2, 5] },
      { model: 'windmill', share: 1.1, size: [0.9, 1.05], radius: 0.4, tall: 1.5 },
      { model: 'barn', share: 0.9, size: [0.85, 1], radius: 0.6, tall: 0.8 },
      { model: 'bison', share: 0.9, size: [0.8, 1.05], radius: 0.36, tall: 0.45, group: [2, 4] },
      { ...tree, share: 0.8, group: [2, 3] },
    ],
  },
  north: { tries: 90, big: 1, plants: [{ ...pine, share: 5 }, { ...tree, share: 1.5 }, rock] },
  south: { tries: 80, big: 1, plants: [{ ...tree, share: 3 }, tallTree, bush, { ...palm, share: 1 }] },
  coast: { tries: 30, big: 1, plants: [palm] },
  woods: { tries: 130, big: 1, plants: [tree, tallTree, bush, { ...pine, share: 0.6 }] },
};

/** Where the blades of a windmill turn, at size 1. */
export const WINDMILL_HUB = { y: 0.98, z: 0.3 };

/** What moves on the sea and in the air. `z` and `x` are board units. */
export const boats: { model: string; x: number; z: number; size: number; heading: number }[] = [
  { model: 'sailboat', x: -27.6, z: 9.6, size: 1.2, heading: 0.35 },
  { model: 'sailboat', x: -23.4, z: 13.4, size: 1.0, heading: -0.3 },
  { model: 'sailboat', x: 23.6, z: 6.2, size: 1.2, heading: 0.5 },
  { model: 'sailboat', x: 8.4, z: 16.6, size: 1.05, heading: 0.1 },
  { model: 'whale', x: -14.4, z: 17.2, size: 1.25, heading: 0.2 },
  { model: 'whale', x: 27.6, z: 12.6, size: 1.05, heading: 2.9 },
];

/** Small clouds over the sea at the edges of the board, never over a Track. */
export const clouds: { x: number; y: number; z: number; size: number }[] = [
  { x: -28.4, y: 2.0, z: 17.6, size: 1.5 },
  { x: -19.8, y: 1.8, z: 19.0, size: 1.0 },
  { x: 27.4, y: 2.0, z: 17.8, size: 1.5 },
  { x: 29.0, y: 1.8, z: 1.8, size: 1.1 },
];

/** Things on the Table round the board. */
export const tableProps: { model: string; x: number; z: number; size: number; heading: number; tint?: string }[] = [
  { model: 'mug', x: -28.6, z: -24.2, size: 1, heading: 0.6 },
  { model: 'pocket-watch', x: -17.4, z: -23.2, size: 1, heading: 0.3 },
  { model: 'ticket-punch', x: 4.6, z: -23.0, size: 1, heading: -0.5 },
  { model: 'card-stack', x: 15.4, z: -23.4, size: 1, heading: 0.25 },
  { model: 'lamp', x: 27.6, z: -24.6, size: 1, heading: -2.4 },
  { model: 'spare-trains', x: -6.4, z: -23.2, size: 1, heading: -0.2, tint: '#c8452f' },
  { model: 'spare-trains', x: -20.2, z: 25.4, size: 1, heading: 0.3, tint: '#0f9d9a' },
  { model: 'card-stack', x: 20.4, z: 25.6, size: 1, heading: -0.4 },
];
