// One lost request must not cost a picture or a model for the whole Game.
import { afterEach, expect, it, vi } from 'vitest';
import { retry } from '../src/board/retry.js';

afterEach(() => { vi.useRealTimers(); });

it('asks again after a lost request, and gives up after the third', async () => {
  vi.useFakeTimers();
  const once = vi.fn().mockRejectedValueOnce(new Error('lost')).mockResolvedValue('here');
  const never = vi.fn().mockRejectedValue(new Error('lost'));
  const results = Promise.allSettled([retry(once), retry(never)]);
  await vi.runAllTimersAsync();
  expect(await results).toMatchObject([{ status: 'fulfilled', value: 'here' }, { status: 'rejected' }]);
  expect(once).toHaveBeenCalledTimes(2);
  expect(never).toHaveBeenCalledTimes(3);
});
