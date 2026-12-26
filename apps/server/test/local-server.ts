// The real Worker and Durable Object in local workerd (through wrangler), on a
// free port and with its own storage folder, for the tests in this folder.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unstable_startWorker } from 'wrangler';

type Worker = Awaited<ReturnType<typeof unstable_startWorker>>;

export class LocalServer {
  readonly #dir = mkdtempSync(join(tmpdir(), 'rallare-server-test-'));
  #worker: Worker | null = null;
  #port = 0;
  base = '';

  constructor(private readonly vars: Record<string, string> = {}) {
    // A page of our own, so the tests need no build of the client.
    mkdirSync(join(this.#dir, 'pages'));
    writeFileSync(join(this.#dir, 'pages/index.html'), '<title>rallare</title>');
    copyFileSync(join(import.meta.dirname, '../../client/public/_headers'), join(this.#dir, 'pages/_headers'));
  }

  async start(): Promise<void> {
    this.#worker = await unstable_startWorker({
      config: join(import.meta.dirname, '../wrangler.jsonc'),
      assets: join(this.#dir, 'pages'),
      bindings: Object.fromEntries(Object.entries(this.vars).map(([name, value]) => [name, { type: 'plain_text', value }])),
      dev: { persist: join(this.#dir, 'state'), server: { hostname: '127.0.0.1', port: this.#port }, inspector: false, logLevel: 'error' },
    });
    const url = await this.#worker.url;
    this.#port = Number(url.port); // A restart comes back at the same address.
    this.base = url.origin;
  }

  async stop(): Promise<void> {
    await this.#worker?.dispose();
    this.#worker = null;
  }

  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }

  async remove(): Promise<void> {
    await this.stop();
    rmSync(this.#dir, { recursive: true, force: true });
  }

  /** `address` stands for the person's IP address, which the rate limits count by. */
  createRoom(body: unknown, address = '10.0.0.1'): Promise<Response> {
    return fetch(`${this.base}/rooms`, { method: 'POST', headers: { 'CF-Connecting-IP': address }, body: JSON.stringify(body) });
  }
}
