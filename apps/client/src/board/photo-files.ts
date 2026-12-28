// The pictures of the Photo board (public/board/, made by art/board.py):
// loads them once for the page, and paints the Wagons in the Seat colours.
import { trainSprites } from './baked.js';
import { colourWagon, lightOf } from './photo-colour.js';
import { PHOTO } from './photo-camera.js';
import { retry } from './retry.js';
import { inIdle } from '../idle.js';

/** A picture that is ready to draw. `per` is how many of its pixels show one Photo pixel. */
export interface Picture { image: CanvasImageSource; per: number }

export interface PhotoFiles {
  /** The Photo, from sharp to small. */
  photo: Picture[];
  table: CanvasImageSource | null;
  extras: CanvasImageSource | null;
  trains: Trains | null;
  /** Everything that stands on the Photo is here, or does not come. Until then only the Photo shows. */
  whole: boolean;
}

/** What has arrived so far. It fills up while the Board already shows. */
export const files: PhotoFiles = { photo: [], table: null, extras: null, trains: null, whole: false };

let loading: Promise<void> | null = null;
const waiting = new Set<() => void>();

/** Loads every picture. `onMore` runs each time something new can be drawn. `done` is when the whole Board stands; the sharp Photo may follow. It fails only if there is no Photo at all. */
export function loadFiles(onMore: () => void): { done: Promise<void>; stop: () => void } {
  waiting.add(onMore);
  loading ??= load().catch((error: unknown) => { loading = null; throw error; });
  return { done: loading, stop: () => waiting.delete(onMore) };
}

/** The small Photo is here. The 3D board shows it while it loads, so then the Photo board can start with it at once. */
export function haveSmallPhoto(image: CanvasImageSource): void {
  if (files.photo.length === 0) files.photo = [{ image, per: 1280 / PHOTO.width }];
}

async function load(): Promise<void> {
  const more = () => { for (const f of waiting) f(); };
  // The small Photo alone first: on a slow line the others would hold it back.
  if (files.photo.length === 0) await picture('photo-small').then((image) => { haveSmallPhoto(image); more(); }, () => {});
  // Then everything that stands on it, in one step: each `more` paints the whole Board again.
  await Promise.allSettled([
    picture('table').then((image) => { files.table = image; }),
    picture('extras').then((image) => { files.extras = image; }),
    picture('trains').then((image) => { files.trains = new Trains(image); }),
  ]);
  files.whole = true;
  const small = files.photo.length > 0;
  if (small) more();
  // After the Board stands: to unpack the sharp Photo takes a slow computer as long as to paint all of it.
  if (small) await new Promise<void>((idle) => inIdle(idle));
  const sharp = picture('photo').then(async (image) => {
    const half = await shrink(image, PHOTO.width / 2, PHOTO.height / 2);
    files.photo = [{ image, per: 1 }, { image: half, per: 0.5 }, { image: await shrink(half, PHOTO.width / 4, PHOTO.height / 4), per: 0.25 }];
    more();
  });
  // The small Photo is already nearly as sharp as most screens show the whole Map.
  if (small) sharp.catch(() => {}); else await sharp;
}

/** The browser unpacks the picture beside the page, so nothing stops while it does. */
const picture = (name: string) => retry(async (): Promise<ImageBitmap | HTMLImageElement> => {
  const url = `/board/${name}.webp`;
  if (typeof createImageBitmap === 'function') {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    return createImageBitmap(await answer.blob());
  }
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
});

/** Half of a picture. In strips with a pause between them, so a slow computer goes on moving. */
async function shrink(image: CanvasImageSource, width: number, height: number): Promise<HTMLCanvasElement> {
  const small = canvasOf(width, height);
  const g = small.getContext('2d')!;
  const strip = Math.ceil(height / 6);
  for (let y = 0; y < height; y += strip) {
    const tall = Math.min(strip, height - y);
    g.drawImage(image, 0, y * 2, width * 2, tall * 2, 0, y, width, tall);
    await new Promise((next) => setTimeout(next));
  }
  return small;
}

export function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export class Trains {
  private readonly source: CanvasRenderingContext2D;
  /** Each Wagon in each colour and size that somebody has needed. On a canvas of its own: a shared one is copied again for each new Wagon. */
  private readonly painted = new Map<string, HTMLCanvasElement>();
  private readonly brush: CanvasRenderingContext2D;

  constructor(image: CanvasImageSource) {
    const { headings, kinds, columns, cell, white } = trainSprites;
    const canvas = canvasOf(columns * cell[0], white + Math.ceil((kinds.length * headings) / columns) * cell[1]);
    this.source = canvas.getContext('2d', { willReadFrequently: true })!;
    this.source.drawImage(image, 0, 0);
    this.brush = canvasOf(cell[0], cell[1]).getContext('2d', { willReadFrequently: true })!;
  }

  /** The picture of this Wagon in this colour. `half` is the small one, for a small Map. */
  wagon(at: { x: number; y: number }, colour: string, half: boolean): HTMLCanvasElement {
    const key = `${colour} ${at.x} ${at.y} ${half}`;
    let wagon = this.painted.get(key);
    if (!wagon) {
      const { cell: [w, h], white } = trainSprites;
      const black = this.source.getImageData(at.x, at.y, w, h);
      colourWagon(black.data, this.source.getImageData(at.x, at.y + white, w, h).data, lightOf(colour), black.data);
      this.brush.putImageData(black, 0, 0);
      const by = half ? 2 : 1;
      wagon = canvasOf(w / by, h / by);
      wagon.getContext('2d')!.drawImage(this.brush.canvas, 0, 0, w / by, h / by);
      this.painted.set(key, wagon);
    }
    return wagon;
  }
}
