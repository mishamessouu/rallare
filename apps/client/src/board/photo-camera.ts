// The one camera that took the Photo of the Board (art/board.py), as plain
// numbers. Blender and the browser both use this file, so a point of the Board
// lands on the same pixel in both. Pure: no three.js, no DOM.

export const PHOTO = {
  /** What the camera looks at, in Board units, and how it leans: the same as the `full` view. */
  target: { x: 0.15, y: 0, z: 1.35 },
  tilt: (33 * Math.PI) / 180,
  distance: 112,
  /** Pixels for one unit at distance 1. */
  focal: 4900,
  /** The size of `photo.webp`, the game board and a little Table. Photo pixels start in its top left corner. */
  width: 3200,
  height: 2100,
  /** Where the camera looks, in Photo pixels. */
  centre: { x: 1600, y: 1050 },
  /** `table.webp` shows more of the Table with fewer pixels: this many Photo pixels for each of its own, round the same centre. */
  table: { width: 1600, height: 1050, scale: 6 },
} as const;

const sin = Math.sin(PHOTO.tilt);
const cos = Math.cos(PHOTO.tilt);
/** Where the camera stands. It looks north and down. */
export const PHOTO_EYE = { x: PHOTO.target.x, y: PHOTO.target.y + PHOTO.distance * cos, z: PHOTO.target.z + PHOTO.distance * sin };

export interface Spot { x: number; y: number; /** Photo pixels for one Board unit there. */ scale: number }

/** Where a point of the Board is on the Photo. x grows east, y up, z south. */
export function onPhoto(x: number, y: number, z: number): Spot {
  const dx = x - PHOTO.target.x;
  const dy = y - PHOTO.target.y;
  const dz = z - PHOTO.target.z;
  const scale = PHOTO.focal / (PHOTO.distance - dy * cos - dz * sin);
  return { x: PHOTO.centre.x + dx * scale, y: PHOTO.centre.y + (dz * cos - dy * sin) * scale, scale };
}

/** The point at height `y` that a Photo pixel shows: the other way round, for the pointer. */
export function fromPhoto(px: number, py: number, y: number): { x: number; z: number } {
  const u = (px - PHOTO.centre.x) / PHOTO.focal;
  const v = (py - PHOTO.centre.y) / PHOTO.focal;
  const dy = y - PHOTO.target.y;
  // v * (distance - dy cos - dz sin) = dz cos - dy sin
  const dz = (v * (PHOTO.distance - dy * cos) + dy * sin) / (cos + v * sin);
  return { x: PHOTO.target.x + u * (PHOTO.distance - dy * cos - dz * sin), z: PHOTO.target.z + dz };
}
