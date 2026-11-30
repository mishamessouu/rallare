// A hidden-information guard (ADR-0001, pillar 1). The Rules interface has no
// function that says which Game events a Player may see, so Rooms filters
// them here, and fails closed: only event types known to be public pass. If
// the Rules ever offer such a function, Rooms uses that instead of this.

import type { GameEvent, PlayerId } from '@rallare/engine';

/** Game event types that anybody may see. A `cardDrawn` from the Deck is still hidden below. */
const PUBLIC_EVENTS: ReadonlySet<string> = new Set<GameEvent['type']>([
  'cardDrawn',
  'marketReset',
  'routeClaimed',
  'ticketsDrawn',
  'ticketsKept',
  'finalRoundStarted',
  'gameEnded',
]);

/**
 * The Game events one Player may see; `null` is a Guest without a Seat. A
 * Train card drawn from the Deck shows as `'hidden'` to all but the Player who
 * drew it, and an unknown event type is dropped.
 */
export function eventsFor(events: GameEvent[], player: PlayerId | null): GameEvent[] {
  return events.flatMap((event): GameEvent[] => {
    if (!PUBLIC_EVENTS.has(event.type)) return [];
    if (event.type === 'cardDrawn' && event.from === 'deck' && event.player !== player) return [{ ...event, card: 'hidden' }];
    return [event];
  });
}
