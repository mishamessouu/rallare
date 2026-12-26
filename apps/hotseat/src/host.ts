// The hot-seat host: it holds the one Game state and is the only caller of
// `setup` and `apply`. Everything on screen is a Player view or a public fact.
// Here the browser plays the part of the Room server, for local playtests
// (issue #26). The online Board never calls `apply` (ADR-0001).
import { apply, setup, view, type Action, type GameEvent, type GameMap, type GameState, type PlayerId, type PlayerView, type RuleError, type SeatConfig } from '@rallare/engine';
import { LOG } from './messages.js';

export interface LogLine {
  player: PlayerId | null;
  text: string;
}

export type ActResult =
  | { ok: true; turnOver: boolean; events: GameEvent[] }
  | { ok: false; error: RuleError };

export class Host {
  state: GameState;
  readonly log: LogLine[] = [];
  /**
   * Turns played so far. The starting ticket choice is not a Turn. A skipped
   * Turn counts as a Turn, as the Rules count it in the Final round.
   */
  turns = 0;

  constructor(map: GameMap, seats: SeatConfig[], seed: number) {
    this.state = setup({ seed, map, seats });
  }

  view(player: PlayerId): PlayerView {
    return view(this.state, player);
  }

  name(player: PlayerId): string {
    return this.state.players.find((p) => p.id === player)?.name ?? player;
  }

  /** True if `apply` would accept this Action now. Nothing changes. */
  allows(player: PlayerId, action: Action): boolean {
    return apply(this.state, player, action).ok;
  }

  /** The Rule error `apply` would give for this Action now, or null if it is legal. Nothing changes. */
  check(player: PlayerId, action: Action): RuleError | null {
    const result = apply(this.state, player, action);
    return result.ok ? null : result.error;
  }

  /**
   * Apply one Action. `turnOver` is true when the acting Player is done:
   * they chose their starting tickets, the Turn passed to someone else, a
   * Turn was skipped, or the Game ended. It reads only public facts: the current Player and the Game events.
   */
  act(player: PlayerId, action: Action): ActResult {
    const starting = this.state.phase === 'choosingTickets';
    const result = apply(this.state, player, action);
    if (!result.ok) return result;
    this.state = result.state;
    for (const e of result.events) this.record(e);
    const after = view(this.state, player);
    const skipped = result.events.filter((e) => e.type === 'turnSkipped').length;
    const turnOver = starting
      || after.phase === 'ended'
      || after.currentPlayer !== player
      || skipped > 0;
    if (turnOver && !starting) this.turns += 1 + skipped;
    return { ok: true, turnOver, events: result.events };
  }

  routeName(routeId: string): string {
    const route = this.state.map.routes.find((r) => r.id === routeId);
    if (!route) return routeId;
    return `${this.cityName(route.a)} to ${this.cityName(route.b)}`;
  }

  cityName(cityId: string): string {
    return this.state.map.cities.find((c) => c.id === cityId)?.name ?? cityId;
  }

  private record(e: GameEvent): void {
    const line = (player: PlayerId | null, text: string) => this.log.push({ player, text });
    switch (e.type) {
      case 'cardDrawn':
        line(e.player, e.card === 'hidden' || e.from === 'deck' ? LOG.deckCard(this.name(e.player)) : LOG.marketCard(this.name(e.player), e.card));
        break;
      case 'marketReset': line(null, LOG.marketReset(this.state.rules.marketWildLimit)); break;
      case 'routeClaimed': line(e.player, LOG.claimed(this.name(e.player), this.routeName(e.routeId), e.points)); break;
      case 'ticketsDrawn': line(e.player, LOG.ticketsDrawn(this.name(e.player), e.count)); break;
      case 'ticketsKept': line(e.player, LOG.ticketsKept(this.name(e.player), e.count)); break;
      case 'finalRoundStarted': line(e.by, LOG.finalRound(this.name(e.by), this.state.rules.finalRoundAt)); break;
      case 'turnSkipped': line(e.player, LOG.skipped(this.name(e.player))); break;
      case 'gameEnded': line(null, LOG.ended()); break;
    }
  }
}
