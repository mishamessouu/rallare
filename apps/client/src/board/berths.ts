// Where every Wagon stands and how it falls into its Slot. Pure, so the 3D
// Board and the Photo board show the same trains and the same Claim animation.
import type { RouteId } from '@rallare/engine';
import type { Point, Track } from './tracks.js';

export const WAGON_KINDS = ['loco', 'coach', 'freight', 'caboose'] as const;
export type WagonKind = typeof WAGON_KINDS[number];

/** The place of one Wagon on a claimed Route. */
export interface Berth extends Point {
  route: RouteId;
  /** 0 is the loco. Wagons drop in this order. */
  order: number;
  heading: number;
  kind: WagonKind;
}

/** Which Wagon stands `order` places behind the front of a train of `length` Wagons. */
export function wagonKind(order: number, length: number): WagonKind {
  if (order === 0) return 'loco';
  if (length >= 4 && order === length - 1) return 'caboose';
  return order % 2 === 1 ? 'coach' : 'freight';
}

export function berthsOf(track: Track): Berth[] {
  const n = track.slots.length;
  // Trains face east where they can, so every loco looks alike.
  const east = n > 1 ? track.slots[n - 1]!.x - track.slots[0]!.x : Math.cos(track.slots[0]!.heading);
  const forward = east >= 0;
  return track.slots.map((s, i) => {
    const order = forward ? n - 1 - i : i;
    return { x: s.x, z: s.z, heading: forward ? s.heading : s.heading + Math.PI, route: track.route.id, order, kind: wagonKind(order, n) };
  });
}

/** Claim animation, in milliseconds. */
const DROP = { perSlot: 150, fall: 340, bounce: 340, height: 5.2 };

/** How long the Claim animation of a train of `length` Wagons takes. */
export const dropTime = (length: number) => (length - 1) * DROP.perSlot + DROP.fall + DROP.bounce;

/** Where the Wagon number `order` is, `since` milliseconds after the Claim: its height above the rails and its stretch. Null before it falls. */
export function dropPose(order: number, since: number): { lift: number; wide: number; high: number; down: boolean } | null {
  const t = since - order * DROP.perSlot;
  if (t < 0) return null;
  if (t < DROP.fall) {
    // Speeds up as it falls, a little stretched.
    const u = t / DROP.fall;
    return { lift: DROP.height * (1 - u * u), wide: 0.94, high: 1.12, down: false };
  }
  const u = Math.min(1, (t - DROP.fall) / DROP.bounce);
  // Squash, spring up, settle.
  const spring = Math.cos(u * Math.PI * 3) * (1 - u) ** 2;
  return { lift: 0.34 * Math.max(0, Math.sin(u * Math.PI * 1.5 - 0.6)) * (1 - u), wide: 1 + 0.2 * spring, high: 1 - 0.38 * spring, down: true };
}
