import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { fromPhoto, onPhoto, PHOTO, PHOTO_EYE } from '../src/board/photo-camera.js';

describe('the Photo camera', () => {
  it('sees what a real camera in the same place sees', () => {
    const fov = (2 * Math.atan(PHOTO.height / 2 / PHOTO.focal) * 180) / Math.PI;
    const camera = new PerspectiveCamera(fov, PHOTO.width / PHOTO.height, 1, 500);
    camera.position.set(PHOTO_EYE.x, PHOTO_EYE.y, PHOTO_EYE.z);
    camera.lookAt(PHOTO.target.x, PHOTO.target.y, PHOTO.target.z);
    camera.updateMatrixWorld();
    for (const [x, y, z] of [[0, 0, 0], [-28, 0.53, -15], [27, 2, 18], [31, -1, 20]] as const) {
      const v = new Vector3(x, y, z).project(camera);
      const spot = onPhoto(x, y, z);
      expect(spot.x).toBeCloseTo(((v.x + 1) / 2) * PHOTO.width, 3);
      expect(spot.y).toBeCloseTo(((1 - v.y) / 2) * PHOTO.height, 3);
    }
  });

  it('finds the point under a pixel again', () => {
    for (const [x, y, z] of [[3, 0.69, -4], [-25, 0.69, 12], [29, -1, -15]] as const) {
      const spot = onPhoto(x, y, z);
      const back = fromPhoto(spot.x, spot.y, y);
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.z).toBeCloseTo(z, 6);
    }
  });

  it('has the whole game board in the picture', () => {
    for (const x of [-32.9, 33.2]) for (const z of [-19.2, 21.6]) {
      const spot = onPhoto(x, -1, z);
      expect(spot.x).toBeGreaterThan(0); expect(spot.x).toBeLessThan(PHOTO.width);
      expect(spot.y).toBeGreaterThan(0); expect(spot.y).toBeLessThan(PHOTO.height);
    }
  });
});
