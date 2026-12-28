// The Maps of the Rules context and the Map validator.
import type { GameMap } from '@rallare/engine';
import us from '../us.json';

export { validateMap, shortestLength, DEFAULT_TICKET_TOLERANCE } from './validate.js';
export { distanceKm } from './geo.js';
export { escapeXml } from './xml.js';
export { projectMap, trackSide } from './layout.js';
export type { Point, Projection } from './layout.js';
export type { MapProblem, MapProblemCode, ValidateOptions } from './validate.js';

/** The United States Map. JSON has no types, so the Map validator test checks it. */
export const US_MAP = us as GameMap;
