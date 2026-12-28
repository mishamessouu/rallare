/** Asks up to three times: one bad moment of the network must not cost a file. */
export async function retry<V>(ask: () => Promise<V>): Promise<V> {
  for (const pause of [400, 1500]) {
    try { return await ask(); } catch { await new Promise((done) => setTimeout(done, pause)); }
  }
  return ask();
}
