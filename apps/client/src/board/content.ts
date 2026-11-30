// The content of the Claytable Look: Terrain region dressing, landmarks, and
// colours. Data only. CONTENT.md says how to add to it.
import type { CityId, RouteColor } from '@rallare/engine';
import type { PropName } from './kit.js';

export interface Landmark { prop: PropName; city: CityId; dx: number; dz: number; y: number; size: number; heading?: number }
export interface Dressing { prop?: PropName; count: number; tints: string[]; ground?: string }

/** Surface heights: land top and sea. */
export const LAND_TOP = 0.53;
export const SEA = -1.155;

export const landmarks: Landmark[] = [
  // Pacific & Atlantic coastal beacons
  { prop: 'lighthouse', city: 'san-francisco', dx: -2.6, dz: 1.2, y: SEA, size: 1.1 },
  { prop: 'lighthouse', city: 'boston', dx: 2.8, dz: -0.9, y: SEA, size: 0.95 },
  { prop: 'barrier', city: 'tampa', dx: -1.6, dz: 1.8, y: SEA, size: 0.84, heading: 1.20 },
  { prop: 'barrier', city: 'miami', dx: -0.84, dz: 1.72, y: SEA, size: 0.72, heading: -0.54 },
  { prop: 'barrier', city: 'houston', dx: 1.42, dz: 1.08, y: SEA, size: 1.18, heading: -0.56 },
  // Tiny sculpted sailboats on the open sea
  { prop: 'boat', city: 'los-angeles', dx: -3.2, dz: 1.8, y: SEA + 0.04, size: 1.15, heading: 0.45 },
  { prop: 'boat', city: 'miami', dx: 3.4, dz: -1.4, y: SEA + 0.04, size: 1.1, heading: -0.6 },
  { prop: 'boat', city: 'new-orleans', dx: 0.4, dz: 3.6, y: SEA + 0.04, size: 1.0, heading: 0.2 },
  // Coastal Florida palms & Midwest barn + silo
  { prop: 'palm', city: 'miami', dx: 0.9, dz: -0.6, y: LAND_TOP, size: 1.05 },
  { prop: 'palm', city: 'tampa', dx: -0.9, dz: 0.7, y: LAND_TOP, size: 0.95 },
  { prop: 'windmill', city: 'omaha', dx: -2.05, dz: -1.6, y: LAND_TOP, size: 0.88 },
  { prop: 'barn', city: 'omaha', dx: -1.6, dz: -1.1, y: LAND_TOP, size: 0.92, heading: 0.35 },
];

/** How each kind of Terrain region is dressed. */
export const dressing: Record<string, Dressing> = {
  mountains: { prop: 'mountain', count: 13, tints: ['#948da6', '#ab99aa', '#847d96'] },
  desert: { prop: 'cactus', count: 16, tints: [], ground: '#efc989' },
  plains: { prop: 'wheat', count: 26, tints: [], ground: '#cfcc88' },
  lakes: { count: 0, tints: [] },
};

export const woodland = {
  attempts: 335,
  tints: ['#3d7d5e', '#6f9b58', '#8ea85c', '#408372', '#8e9447', '#b69b54'],
  pineTints: ['#2f6b52', '#3a7a5c', '#285e4b'],
};

/** The clay colour of each Route colour. Grey stays a plain grey, so it never reads as white. */
export const ROUTE_CLAY: Record<RouteColor, string> = {
  red: '#d62822',
  orange: '#f28918',
  yellow: '#f2cc1f',
  green: '#329d44',
  blue: '#2663cf',
  purple: '#8748c7',
  black: '#2c2a2f',
  white: '#faf7f0',
  grey: '#828482',
};

/** The bed under each Slot. Grey Slots get a darker bed, so they read as grey from far away. */
export const BED = '#7e664b';
export const GREY_BED = '#56514b';
