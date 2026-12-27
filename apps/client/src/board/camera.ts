// Where the camera stands. A long lens a little to the south looks down at
// the board. The lens is shifted, not turned, to centre the Map in the part
// of the screen that no panel covers, so turning still goes round the Map.
import * as T from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LAND_TOP } from './content.js';
import type { Point } from './tracks.js';
import { VIEWS, viewPoints, type ViewId } from './views.js';

export const LENS = 26;

export interface Rect { left: number; top: number; right: number; bottom: number }

export interface CameraPose {
  target: T.Vector3;
  /** Turned east, and leaning from straight above, in radians. */
  turn: number;
  tilt: number;
  distance: number;
  /** Lens shift, in CSS pixels. */
  shiftX: number;
  shiftY: number;
}

export function applyPose(camera: T.PerspectiveCamera, pose: CameraPose, width: number, height: number): void {
  camera.position.setFromSphericalCoords(pose.distance, Math.max(0.01, pose.tilt), pose.turn).add(pose.target);
  camera.up.set(0, 1, 0);
  camera.lookAt(pose.target);
  nearPlane(camera, pose.distance);
  shiftLens(camera, pose.shiftX, pose.shiftY, width, height);
}

/** What the camera sees starts closer when the camera is closer, or it would cut off the front of the board. */
export function nearPlane(camera: T.PerspectiveCamera, distance: number): void {
  camera.near = Math.max(1, distance * 0.25);
  camera.far = distance + 160;
  camera.updateProjectionMatrix();
}

export function shiftLens(camera: T.PerspectiveCamera, x: number, y: number, width: number, height: number): void {
  camera.aspect = width / height;
  camera.setViewOffset(width, height, -x, -y, width, height);
}

/** The pose the camera has now, after the Player moved it. */
export function readPose(camera: T.PerspectiveCamera, controls: OrbitControls, shiftX: number, shiftY: number): CameraPose {
  const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  return { target: controls.target.clone(), turn: s.theta, tilt: s.phi, distance: s.radius, shiftX, shiftY };
}

export function mixPoses(a: CameraPose, b: CameraPose, t: number): CameraPose {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    target: a.target.clone().lerp(b.target, t),
    turn: mix(a.turn, b.turn),
    tilt: mix(a.tilt, b.tilt),
    // Zoom feels even when the distance changes by the same factor each moment.
    distance: a.distance * (b.distance / a.distance) ** t,
    shiftX: mix(a.shiftX, b.shiftX),
    shiftY: mix(a.shiftY, b.shiftY),
  };
}

/** The nearest pose that shows all of a view inside the free rectangle. */
export function viewPose(id: ViewId, width: number, height: number, free: Rect): CameraPose {
  const view = VIEWS[id];
  const points = viewPoints(id);
  const roomX = Math.max(120, free.right - free.left) * view.fill;
  // Room for the names of the northern Cities.
  const top = free.top + Math.min(20, height * 0.02);
  const roomY = Math.max(120, free.bottom - top) * view.fill;
  const target = new T.Vector3((view.minX + view.maxX) / 2, 0, (view.minZ + view.maxZ) / 2);
  const camera = new T.PerspectiveCamera(LENS, width / height, 1, 1000);
  const pose: CameraPose = { target, turn: 0, tilt: T.MathUtils.degToRad(view.tilt), distance: 100, shiftX: 0, shiftY: 0 };
  let near = 10;
  let far = 900;
  let box = { x: 0, y: 0 };
  for (let i = 0; i < 24; i++) {
    pose.distance = (near + far) / 2;
    applyPose(camera, pose, width, height);
    const b = boundsOnScreen(camera, points, width, height);
    box = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    if (b.maxX - b.minX > roomX || b.maxY - b.minY > roomY) near = pose.distance; else far = pose.distance;
  }
  pose.shiftX = (free.left + free.right) / 2 - box.x;
  pose.shiftY = (top + free.bottom) / 2 - box.y;
  return pose;
}

function boundsOnScreen(camera: T.PerspectiveCamera, points: Point[], width: number, height: number) {
  camera.updateMatrixWorld();
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const v = new T.Vector3();
  for (const p of points) {
    // A little sea in front of the coast, and room for a mountain behind it.
    for (const y of [LAND_TOP - 1, LAND_TOP + 0.5]) {
      v.set(p.x, y, p.z).project(camera);
      const x = ((v.x + 1) / 2) * width;
      const s = ((1 - v.y) / 2) * height;
      box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, s); box.maxY = Math.max(box.maxY, s);
    }
  }
  return box;
}

/** Keeps the Map under the camera: the closer it is, the further it may move from the middle. */
export function keepOnMap(target: T.Vector3, distance: number, whole: CameraPose): void {
  const free = T.MathUtils.clamp(1.25 - distance / whole.distance, 0.06, 1);
  target.x = T.MathUtils.clamp(target.x, whole.target.x - 27 * free, whole.target.x + 27 * free);
  target.z = T.MathUtils.clamp(target.z, whole.target.z - 17 * free, whole.target.z + 17 * free);
  target.y = 0;
}

/** The front page: a slow flight low over the country. `t` is in seconds. */
export function cinematicPose(t: number, width: number, height: number): CameraPose {
  const wide = width >= height;
  return {
    target: new T.Vector3(1 + 13 * Math.sin(t * 0.045 - 0.5), 0, 1.5 + 4.5 * Math.sin(t * 0.063 + 0.6)),
    turn: 0.34 * Math.sin(t * 0.038 + 0.9),
    tilt: 1.02 + 0.07 * Math.sin(t * 0.05),
    distance: (wide ? 46 : 60) + 6 * Math.sin(t * 0.041 + 2),
    shiftX: 0,
    shiftY: 0,
  };
}
