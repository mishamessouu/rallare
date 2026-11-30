// A hidden-information guard (ADR-0001, pillar 1). The Rules interface has no
// function that says which Game events a Player may see, so Rooms filters
// them here, and fails closed: only event types known to be public pass. If
// the Rules ever offer such a function, Rooms uses that instead of this.

import type { GameEvent } from '@rallare/engine';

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

declare const checked: unique symbol;

/** Game events that passed publicEvents. Only publicEvents makes this type, so raw events cannot reach a Guest by mistake. */
export type PublicEvents = GameEvent[] & { readonly [checked]: true };

/**
 * The Game events that may leave the server, the same for every Guest. A
 * Train card drawn from the Deck is `'hidden'`, for the drawer too, as the
 * engine emits it: the drawer sees the card in their own Player view. An
 * unknown event type is dropped.
 */
export function publicEvents(events: GameEvent[]): PublicEvents {
  return events.flatMap((event): GameEvent[] => {
    if (!PUBLIC_EVENTS.has(event.type)) return [];
    if (event.type === 'cardDrawn' && event.from === 'deck') return [{ ...event, card: 'hidden' }];
    return [event];
  }) as PublicEvents;
}
