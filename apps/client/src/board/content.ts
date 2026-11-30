// The content of the Claytable Look: Terrain region dressing, landmarks, and
// colours. Data only. CONTENT.md says how to add to it.
import type { CityId, RouteColor } from '@rallare/engine';
import type { PropName } from './kit.js';

export interface Landmark { prop: PropName; city: CityId; dx: number; dz: number; y: number; size: number }
export interface Dressing { prop?: PropName; count: number; tints: string[]; ground?: string }

/** Surface heights: land top and sea. */
export const LAND_TOP = 0.53;
export const SEA = -1.155;

export const landmarks: Landmark[] = [
  { prop: 'lighthouse', city: 'san-francisco', dx: -2.6, dz: 1.2, y: SEA, size: 1.1 },
];

/** How each kind of Terrain region is dressed. */
export const dressing: Record<string, Dressing> = {
  mountains: { prop: 'mountain', count: 22, tints: ['#a098ad', '#b9a4b1', '#958d9e'] },
  desert: { prop: 'cactus', count: 16, tints: [], ground: '#efc989' },
  plains: { prop: 'wheat', count: 26, tints: [], ground: '#cfcc88' },
  lakes: { count: 0, tints: [] },
};

export const woodland = { attempts: 520, tints: ['#448264', '#78a05f', '#96ad64', '#478879'] };

/** The clay colour of each Route colour. Grey stays a plain grey, so it never reads as white. */
export const ROUTE_CLAY: Record<RouteColor, string> = {
  red: '#cc4436',
  orange: '#e8862e',
  yellow: '#ecc531',
  green: '#3f9a4d',
  blue: '#3466c4',
  purple: '#8452bd',
  black: '#353235',
  white: '#f7f3ea',
  grey: '#8d8b87',
};

/** The bed under each Slot. Grey Slots get a darker bed, so they read as grey from far away. */
export const BED = '#8f7556';
export const GREY_BED = '#5f5a54';
