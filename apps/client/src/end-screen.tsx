// The end of a Game: who won and why, and Play again.
import { nameOf, TicketLine } from './hud.js';
import { t } from './messages.js';
import type { SeatState } from './table-state.js';

export function EndScreen({
  s,
  lobbyReady,
  onHide,
  onPlayAgain,
  onBackToLobby,
}: {
  s: SeatState;
  lobbyReady: boolean;
  onHide: () => void;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}) {
  const scores = (s.final ?? []).slice().sort((a, b) => a.rank - b.rank);
  const winners = scores.filter((x) => x.rank === 1).map((x) => nameOf(s, x.player));
  return (
    <div className="end" role="dialog" aria-label={t.tabEnded}>
      <div className="panel end-card">
        <h1>{winners.length > 1 ? t.sharedWin(winners) : t.winner(winners[0] ?? '')}</h1>
        <p className="facts">{t.endFacts(s.turns, s.seed)}</p>
        <table className="scores">
          <thead>
            <tr><th>{t.colRank}</th><th>{t.colPlayer}</th><th>{t.colRoutes}</th><th>{t.colTicketPoints}</th><th>{t.colLongest}</th><th>{t.colTotal}</th></tr>
          </thead>
          <tbody>
            {scores.map((x) => {
              const p = s.seats.find((q) => q.id === x.player);
              return (
                <tr key={x.player} data-rank={x.rank} className={x.rank === 1 ? 'first' : ''}>
                  <td className="rank">{x.rank}</td>
                  <td className="player"><span className="dot" style={{ background: p?.color }} />{p?.name}</td>
                  <td>{x.routePoints}</td>
                  <td>
                    {x.ticketPoints > 0 ? `+${x.ticketPoints}` : x.ticketPoints}
                    <ul className="ticket-results">
                      {x.ticketsCompleted.map((id) => <li key={id} className="done">✓ <TicketLine id={id} /></li>)}
                      {x.ticketsFailed.map((id) => <li key={id} className="failed">✗ <TicketLine id={id} /></li>)}
                    </ul>
                  </td>
                  <td>{x.longestLine}{x.longestLineBonus ? <strong> +{x.longestLineBonus}</strong> : null}</td>
                  <td className="total">{x.total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="end-actions">
          <button type="button" className="ghost" onClick={onHide}>{t.showBoard}</button>
          <button
            type="button"
            className="primary"
            data-action="again"
            onClick={lobbyReady ? onBackToLobby : onPlayAgain}
          >
            {lobbyReady ? t.backToLobby : t.playAgain}
          </button>
        </div>
      </div>
    </div>
  );
}
