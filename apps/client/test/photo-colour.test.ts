// A Wagon on the Photo board has the colour the light gives it: black + C * (white - black).
import { expect, it } from 'vitest';
import { colourWagon, lightOf, mixColours } from '../src/board/photo-colour.js';

const paint = (black: number[], white: number[], colour: string) => {
  const out = new Uint8ClampedArray(black.length);
  colourWagon(Uint8ClampedArray.from(black), Uint8ClampedArray.from(white), lightOf(colour), out);
  return [...out];
};
const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${got} is not ${want}`).toBeLessThanOrEqual(1));

it('gives back the black and the white picture for those two colours', () => {
  near(paint([30, 60, 90, 255], [200, 210, 220, 128], '#000000'), [30, 60, 90, 255]);
  near(paint([30, 60, 90, 255], [200, 210, 220, 255], '#ffffff'), [200, 210, 220, 255]);
});

it('leaves a part alone that has no colour of its own', () => {
  near(paint([120, 80, 40, 255], [120, 80, 40, 255], '#0a7d7a'), [120, 80, 40, 255]);
});

it('shows a fully lit part in the Seat colour itself', () => {
  near(paint([0, 0, 0, 255], [255, 255, 255, 255], '#8b5a2b'), [0x8b, 0x5a, 0x2b, 255]);
});

it('mixes colours as light, so half way between black and white is a light grey', () => {
  expect(mixColours('#000000', '#ffffff', 0.5)).toBe('#bcbcbc');
  expect(mixColours('#0a7d7a', '#ffffff', 0)).toBe('#0a7d7a');
});
