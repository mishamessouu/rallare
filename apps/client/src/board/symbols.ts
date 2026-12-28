// The Colour symbols, drawn on a canvas: for the texture of the 3D board and for the Photo board.
import type { RouteColor } from '@rallare/engine';

export const SYMBOLS: RouteColor[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];
const SYMBOL_PATHS: Partial<Record<RouteColor, string>> = {
  red: 'M10 4a6 6 0 1 0 0.01 0z',
  orange: 'M10 2.5L17.5 10L10 17.5L2.5 10z',
  yellow: 'M10 3L17.5 16.5L2.5 16.5z',
  green: 'M4 4h12v12h-12z',
  blue: 'M10 2.5C14 8.5 16 11 16 13A6 6 0 0 1 4 13C4 11 6 8.5 10 2.5z',
  purple: 'M10 2.5L16.5 6.2L16.5 13.8L10 17.5L3.5 13.8L3.5 6.2z',
  black: 'M7 3h6v4h4v6h-4v4H7v-4H3V7h4z',
};

/** Draws one Colour symbol in a square of 20 by 20, from the top left corner. */
export function drawSymbol(g: CanvasRenderingContext2D, color: RouteColor): void {
  g.lineJoin = 'round';
  if (color === 'white') {
    // A dark ring on a white plate.
    g.fillStyle = '#fffdf6';
    g.beginPath(); g.arc(10, 10, 9.6, 0, 7); g.fill();
    g.strokeStyle = '#4d4334';
    g.lineWidth = 3.4;
    g.beginPath(); g.arc(10, 10, 5.8, 0, 7); g.stroke();
    return;
  }
  const shape = new Path2D(SYMBOL_PATHS[color]);
  g.strokeStyle = color === 'yellow' ? '#6b4a06' : 'rgba(20,14,10,0.6)';
  g.lineWidth = 3;
  g.stroke(shape);
  g.fillStyle = '#ffffff';
  g.fill(shape);
}
