import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameItem, SyncPayload } from '@khatma/shared';
import { KhatmaDatabase } from '../electron/db.js';

function makeGame(n: number, patch: Partial<GameItem> = {}): GameItem {
  return {
    id: `steam-${n}`,
    appId: n,
    title: `Game ${n}`,
    status: 'up_next',
    order: n,
    playtimeMinutes: 60,
    estimatedHours: 10,
    completionStyle: 'main',
    genres: ['Action'],
    tags: [],
    coverUrl: '',
    isInstalled: false,
    sizeOnDiskBytes: 0,
    whereLeftOff: '',
    source: 'steam_api',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...patch,
  };
}

describe('questa.db never loses the library', () => {
  let dir: string;
  let open: KhatmaDatabase[];

  const openDb = async (): Promise<KhatmaDatabase> => {
    const db = new KhatmaDatabase(dir);
    await db.init();
    open.push(db);
    return db;
  };
  const closeDb = (db: KhatmaDatabase): void => {
    open = open.filter((d) => d !== db);
    db.close();
  };

  beforeEach(() => {
    // Arabic and spaces: Windows user folders often have both
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'questa قاعدة '));
    open = [];
  });
  afterEach(() => {
    for (const db of open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('keeps the stored games when a save contains a broken row', async () => {
    const db = await openDb();
    db.replaceAllGames([makeGame(1), makeGame(2)]);
    const broken = makeGame(3, { title: undefined as unknown as string });
    expect(() => db.replaceAllGames([makeGame(1), broken])).toThrow();
    expect(db.getGames().map((g) => g.id)).toEqual(['steam-1', 'steam-2']);
  });

  it('stores a game whose order or date is missing instead of failing the whole save', async () => {
    const db = await openDb();
    db.replaceAllGames([
      makeGame(1, { order: Number.NaN, updatedAt: undefined as unknown as string }),
      makeGame(2),
    ]);
    expect(db.getGames().map((g) => g.id).sort()).toEqual(['steam-1', 'steam-2']);
    expect(db.getGames().every((g) => Number.isFinite(g.order))).toBe(true);
  });

  it('restores the last good copy when questa.db is damaged, and keeps the damaged file', async () => {
    const first = await openDb();
    first.replaceAllGames([makeGame(1), makeGame(2)]);
    closeDb(first);
    closeDb(await openDb()); // a normal start keeps a copy of the good file

    for (const damage of [Buffer.alloc(0), Buffer.alloc(8192), Buffer.from('not a database')]) {
      fs.writeFileSync(path.join(dir, 'questa.db'), damage);
      const db = await openDb();
      expect(db.getGames().map((g) => g.id)).toEqual(['steam-1', 'steam-2']);
      closeDb(db);
    }
    expect(fs.readdirSync(dir).some((f) => f.includes('.corrupt-'))).toBe(true);
  });

  it('still starts when both the file and its copy are damaged', async () => {
    fs.writeFileSync(path.join(dir, 'questa.db'), 'garbage');
    fs.writeFileSync(path.join(dir, 'questa.db.bak'), 'garbage');
    const db = await openDb();
    expect(db.getGames()).toEqual([]);
    expect(db.getSettings().language).toBe('ar');
  });

  it('skips one unreadable row and keeps the rest', async () => {
    const db = await openDb();
    db.replaceAllGames([makeGame(1), makeGame(2)]);
    const raw = (db as unknown as { db: { run(sql: string): void } }).db;
    raw.run(`UPDATE games SET data_json = '{"id":"steam-1"' WHERE id = 'steam-1'`);
    raw.run(`INSERT INTO kv_store (key, value_json) VALUES ('friends_cache', '{oops')`);
    expect(db.getGames().map((g) => g.id)).toEqual(['steam-2']);
    expect(db.getFriendsCache()).toEqual([]);
  });

  it('never lets a slow background write replace a newer one', async () => {
    const db = await openDb();
    db.replaceAllGames([makeGame(1)]);
    const slow = db.flushAsync();
    db.replaceAllGames([makeGame(1), makeGame(2)]);
    closeDb(db); // quitting while the write above is still running
    await slow;
    const again = await openDb();
    expect(again.getGames()).toHaveLength(2);
    expect(fs.readdirSync(dir).filter((f) => f.includes('.tmp.'))).toEqual([]);
  });

  it('keeps everything when an imported backup has a bad entry in the middle', async () => {
    const db = await openDb();
    db.replaceAllGames([makeGame(1)]);
    db.upsertSeason({ id: 's1', name: 'Winter', updatedAt: '2026-12-01T00:00:00.000Z' } as never);
    const bad = {
      ...db.exportPayload(),
      games: [makeGame(7)],
      sessions: [{ id: null }],
    } as unknown as SyncPayload;
    expect(() => db.importPayload(bad)).toThrow();
    expect(db.getGames().map((g) => g.id)).toEqual(['steam-1']);
    expect(db.getSeasons()).toHaveLength(1);
  });

  it('refuses a backup that is not a Questa backup', async () => {
    const db = await openDb();
    db.replaceAllGames([makeGame(1)]);
    for (const junk of [null, 'text', { games: 'x' }, { games: [{ id: 5 }] }, {}]) {
      expect(() => db.importPayload(junk as unknown as SyncPayload)).toThrow();
    }
    expect(db.getGames()).toHaveLength(1);
  });

  it('round-trips an export through import', async () => {
    const db = await openDb();
    db.replaceAllGames([makeGame(1, { whereLeftOff: 'وقفت عند الزعيم' }), makeGame(2)]);
    db.saveSettings({ ...db.getSettings(), language: 'en', theme: 'paper-light' });
    const payload = db.exportPayload();
    db.replaceAllGames([]);
    db.saveSettings({ ...db.getSettings(), language: 'ar' });
    db.importPayload(payload);
    expect(db.getGames()[0].whereLeftOff).toBe('وقفت عند الزعيم');
    expect(db.getSettings().language).toBe('en');
    expect(db.getSettings().theme).toBe('paper-light');
  });

  it('keeps demos at startup when the user turned that filter off', async () => {
    const db = await openDb();
    db.saveSettings({ ...db.getSettings(), excludeDemosAndTools: false });
    db.replaceAllGames([makeGame(1, { title: 'Hollow Knight Demo' })]);
    closeDb(db);
    expect((await openDb()).getGames()).toHaveLength(1);
  });

  it('reads the database of an older version that lacks newer settings', async () => {
    const db = await openDb();
    db.saveSettings({ language: 'en', budget: { weekdayHours: 1 } } as never);
    closeDb(db);
    const s = (await openDb()).getSettings();
    expect(s.language).toBe('en');
    expect(s.budget.weekdayHours).toBe(1);
    expect(Array.isArray(s.budget.weekendDays)).toBe(true);
    expect(s.closeToTray).toBe(true);
  });

  it('saves and reads a 6000-game library quickly', async () => {
    const db = await openDb();
    const games = Array.from({ length: 6000 }, (_, i) => makeGame(i + 1));
    const started = performance.now();
    db.replaceAllGames(games);
    db.flushImmediate();
    expect(db.getGames()).toHaveLength(6000);
    expect(performance.now() - started).toBeLessThan(4000);
  });
});
