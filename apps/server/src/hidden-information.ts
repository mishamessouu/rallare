// A hidden-information guard (ADR-0001, pillar 1). The Rules interface has no
// function that says which Game events a Player may see, so Rooms filters
// them here, and fails closed: only fields known to be public pass. If
// the Rules ever offer such a function, Rooms uses that instead of this.

import type { GameEvent } from '@rallare/engine';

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
    switch (event.type) {
      case 'cardDrawn':
        if (event.from === 'deck') return [{ type: event.type, player: event.player, from: 'deck', card: 'hidden' }];
        if (event.from === 'market') return [{ type: event.type, player: event.player, from: 'market', card: event.card }];
        return [];
      case 'routeClaimed':
        return [{ type: event.type, player: event.player, routeId: event.routeId, points: event.points }];
      case 'ticketsDrawn':
      case 'ticketsKept':
        return [{ type: event.type, player: event.player, count: event.count }];
      case 'finalRoundStarted':
        return [{ type: event.type, by: event.by }];
      case 'turnSkipped':
        return [{ type: event.type, player: event.player }];
      case 'marketReset':
      case 'gameEnded':
        return [{ type: event.type }];
      default:
        return [];
    }
  }) as PublicEvents;
}
