// The pictures of the Photo board (public/board/, made by art/board.py):
// loads them once for the page, and paints the Wagons in the Seat colours.
import { trainSprites } from './baked.js';
import { colourWagon, lightOf } from './photo-colour.js';
import { PHOTO } from './photo-camera.js';
import { retry } from './retry.js';

/** A picture that is ready to draw. `per` is how many of its pixels show one Photo pixel. */
export interface Picture { image: CanvasImageSource; per: number }

export interface PhotoFiles {
  /** The Photo, from sharp to small. */
  photo: Picture[];
  table: CanvasImageSource | null;
  extras: CanvasImageSource | null;
  trains: Trains | null;
}

/** What has arrived so far. It fills up while the Board already shows. */
export const files: PhotoFiles = { photo: [], table: null, extras: null, trains: null };

let loading: Promise<void> | null = null;
const waiting = new Set<() => void>();

/** Loads every picture. `onMore` runs each time one has arrived. The promise fails only if there is no Photo at all. */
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
  await Promise.allSettled([
    picture('photo').then((image) => {
      const half = shrink(image, PHOTO.width / 2, PHOTO.height / 2);
      files.photo = [{ image, per: 1 }, { image: half, per: 0.5 }, { image: shrink(half, PHOTO.width / 4, PHOTO.height / 4), per: 0.25 }];
      more();
    }),
    picture('table').then((image) => { files.table = image; more(); }),
    picture('extras').then((image) => { files.extras = image; more(); }),
    picture('trains').then((image) => { files.trains = new Trains(image); more(); }),
  ]);
  if (files.photo.length === 0) throw new Error('The Photo of the Board did not arrive.');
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

function shrink(image: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const small = canvasOf(width, height);
  small.getContext('2d')!.drawImage(image, 0, 0, width, height);
  return small;
}

export function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** All Wagons in one colour, painted when somebody first needs them. */
interface Sheet { full: HTMLCanvasElement; half: HTMLCanvasElement; done: Set<number> }

export class Trains {
  private readonly source: CanvasRenderingContext2D;
  private readonly sheets = new Map<string, Sheet>();

  constructor(image: CanvasImageSource) {
    const { headings, kinds, columns, cell, white } = trainSprites;
    const canvas = canvasOf(columns * cell[0], white + Math.ceil((kinds.length * headings) / columns) * cell[1]);
    this.source = canvas.getContext('2d', { willReadFrequently: true })!;
    this.source.drawImage(image, 0, 0);
  }

  /** The sheet with this Wagon in this colour, and its corner there. `half` is the small sheet, for a small Map. */
  wagon(at: { x: number; y: number }, colour: string, half: boolean): CanvasImageSource {
    const { columns, cell: [w, h], white } = trainSprites;
    let sheet = this.sheets.get(colour);
    if (!sheet) {
      sheet = { full: canvasOf(columns * w, white), half: canvasOf((columns * w) / 2, white / 2), done: new Set() };
      this.sheets.set(colour, sheet);
    }
    const key = at.y * 10_000 + at.x;
    if (!sheet.done.has(key)) {
      sheet.done.add(key);
      const black = this.source.getImageData(at.x, at.y, w, h);
      colourWagon(black.data, this.source.getImageData(at.x, at.y + white, w, h).data, lightOf(colour), black.data);
      sheet.full.getContext('2d')!.putImageData(black, at.x, at.y);
      sheet.half.getContext('2d')!.drawImage(sheet.full, at.x, at.y, w, h, at.x / 2, at.y / 2, w / 2, h / 2);
    }
    return half ? sheet.half : sheet.full;
  }
}
