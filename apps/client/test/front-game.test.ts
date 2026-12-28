// The front page shows a Game that was played before. This test plays it again on the real Rules.
// After a change of the Rules or the Map, `npx vitest run apps/client/test/front-game.test.ts -u` writes the new one down.
import { expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { Host } from '../src/local/host.js';
import { fastForward, LOCAL_SEATS } from '../src/local/local-room.js';

it('the Game on the front page is a real one', async () => {
  const host = new Host(US_MAP, LOCAL_SEATS, 7);
  fastForward(host, Infinity);
  const claims = host.events.flatMap((e) => (e.type === 'routeClaimed' ? [`  ${JSON.stringify([e.routeId, e.player])}`] : []));
  await expect(`[\n${claims.join(',\n')}\n]\n`).toMatchFileSnapshot('../src/local/front-game.json');
});
