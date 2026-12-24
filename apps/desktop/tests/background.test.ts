import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameItem } from '@khatma/shared';
import { DiscordRpcClient } from '../electron/discordRpc.js';
import { DiskImageCache } from '../electron/imageCache.js';
import { applyHydration, MetadataHydrator } from '../electron/metadataHydrator.js';

const game = (n: number, patch: Partial<GameItem> = {}): GameItem =>
  ({ id: `g${n}`, title: `Game ${n}`, genres: [], tags: [], estimatedHours: 14, ...patch }) as GameItem;
const noCache = {
  getHltbCache: () => null,
  setHltbCache: () => {},
  getStoreCache: () => null,
  setStoreCache: () => {},
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('game length lookup', () => {
  it('asks a blocked HowLongToBeat once, not once per game, and keeps real hours', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return new Response('blocked', { status: 403 });
    });
    const hydrator = new MetadataHydrator(noCache, () => {});
    const known = await hydrator.hydrateOneNow(
      game(1, { hltbSource: 'hltb', hltbMainHours: 63, hltbExtrasHours: 90, hltbCompletionistHours: 150 })
    );
    expect(known).toMatchObject({ hltbSource: 'hltb', hltbMainHours: 63, hltbCompletionistHours: 150 });
    const before = asked.length;
    for (let n = 2; n < 12; n++) await hydrator.hydrateOneNow(game(n));
    expect(asked.length).toBe(before);
  });

  it('keeps what the player changed while the game was waiting', () => {
    const patch = { hltbMainHours: 10, hltbExtrasHours: 20, hltbCompletionistHours: 30, hltbSource: 'hltb' as const };
    expect(applyHydration(game(1, { completionStyle: 'extras' }), patch).estimatedHours).toBe(20);
    expect(applyHydration(game(1, { manualEstimatedHours: 7 }), patch)).toMatchObject({
      estimatedHours: 7,
      hltbSource: 'manual',
    });
  });
});

describe('Discord presence', () => {
  class FakePipe extends EventEmitter {
    sent = 0;
    write = () => ++this.sent;
    destroy = () => {};
  }

  // The client only uses the Windows named pipe
  it.runIf(process.platform === 'win32')('connects again after Discord closes, and a late pipe error does not crash the app', async () => {
    const pipes: FakePipe[] = [];
    vi.spyOn(net, 'createConnection').mockImplementation((() => {
      const pipe = new FakePipe();
      pipes.push(pipe);
      setImmediate(() => pipe.emit('connect'));
      return pipe;
    }) as never);
    const client = new DiscordRpcClient();
    await client.updateActivity('1', 'a', 'b');
    await client.updateActivity('1', 'a', 'c');
    expect(pipes).toHaveLength(1);
    expect(() => pipes[0].emit('error', new Error('EPIPE'))).not.toThrow();
    pipes[0].emit('close');
    await client.updateActivity('1', 'a', 'd');
    expect(pipes).toHaveLength(2);
    expect(pipes[1].sent).toBe(2);
  });
});

describe('image cache', () => {
  it('downloads a cover once when it is asked for many times together', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'questa-img-'));
    let downloads = 0;
    vi.stubGlobal('fetch', async () => {
      downloads++;
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
    });
    try {
      const cache = new DiskImageCache(dir);
      const url = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/10/library_600x900.jpg';
      const all = await Promise.all(Array.from({ length: 20 }, () => cache.getOrFetch(url)));
      expect(all.every((r) => r?.data.length === 3)).toBe(true);
      await cache.getOrFetch(url);
      expect(downloads).toBe(1);

      // An old copy is shown at once and refreshed one time in the background
      const metaFile = fs.readdirSync(path.join(dir, 'image-cache')).find((f) => f.endsWith('.json'))!;
      const metaPath = path.join(dir, 'image-cache', metaFile);
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      fs.writeFileSync(metaPath, JSON.stringify({ ...meta, lastAccessMs: 0 }));
      await Promise.all([cache.getOrFetch(url), cache.getOrFetch(url), cache.getOrFetch(url)]);
      await new Promise((r) => setTimeout(r, 100));
      expect(downloads).toBe(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  it('does not store a web page or an empty file as a cover', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'questa-img-'));
    const url = 'https://shared.fastly.steamstatic.com/a.jpg';
    try {
      const cache = new DiskImageCache(dir);
      vi.stubGlobal('fetch', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
      expect(await cache.getOrFetch(url)).toBeNull();
      vi.stubGlobal('fetch', async () => new Response('', { headers: { 'content-type': 'image/png' } }));
      expect(await cache.getOrFetch(url)).toBeNull();
      expect(cache.getStats().files).toBe(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
