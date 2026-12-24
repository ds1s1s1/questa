import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import {
  DEFAULT_BUDGET,
  migrateAutoDumpedSchedule,
  type AchievementItem,
  type AppSettings,
  type FriendSummary,
  type GameItem,
  type PlaySession,
  type Season,
  type SyncPayload,
  type UserProfile,
} from '@khatma/shared';
import { writeAtomicFile, writeAtomicFileAsync } from './backup.js';
import { UserFacingError } from './errors.js';
import { isNonGameSteamTool } from './steamLocal.js';
import type { HltbEstimate } from './metadataHydrator.js';

export const DEFAULT_PROFILE: UserProfile = {
  uid: 'local-player',
  username: 'player1',
  displayName: 'اللاعب الأول',
  avatarUrl: '',
  avatarMode: 'custom',
  bannerUrl: '',
  bio: '',
  themeAccent: '#e5a93c',
  steamId: '',
  useSteamMirrorLayout: true,
  backloggdUsername: '',
  isPublic: true,
  showcaseAppIds: [],
  stats: {
    completedCount: 0,
    totalHoursLogged: 0,
    xp: 0,
    rankTitleAr: 'مبتدئ الباك لوق',
    rankTitleEn: 'Backlog Rookie',
    streakDays: 0,
  },
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'ar',
  theme: 'obsidian-gold',
  defaultCompletionStyle: 'main',
  minimizeToTray: false,
  closeToTray: true,
  zenMode: false,
  onboardingCompleted: false,
  excludeSteamHiddenGames: true,
  excludeDemosAndTools: true,
  hiddenAppIds: [],
  steamPath: '',
  steamId: '',
  budget: DEFAULT_BUDGET,
  autoTrackSessions: true,
  playReminderEnabled: false,
  playReminderTime: '21:00',
  lateNightGuardMinutes: 180,
  discordRpcEnabled: false,
  discordClientId: '',
  wishlistGatekeeperRatio: 2,
  wishlistPermitsUsed: 0,
};

export class KhatmaDatabase {
  private SQL!: SqlJsStatic;
  private db!: Database;
  private readonly dbPath: string;
  private readonly legacyDbPath: string;
  private flushTimer: NodeJS.Timeout | null = null;
  private flushInFlight: Promise<void> | null = null;
  private flushDirty = false;
  private writeVersion = 0;
  private inTransaction = false;
  private closed = false;

  constructor(userDataDir: string) {
    this.dbPath = path.join(userDataDir, 'questa.db');
    this.legacyDbPath = path.join(userDataDir, 'khatma.db');
  }

  async init(): Promise<void> {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const wasmBinary = fs.readFileSync(wasmPath);
    const arrayBuffer = wasmBinary.buffer.slice(
      wasmBinary.byteOffset,
      wasmBinary.byteOffset + wasmBinary.byteLength
    );
    this.SQL = await initSqlJs({ wasmBinary: arrayBuffer });

    if (!fs.existsSync(this.dbPath) && fs.existsSync(this.legacyDbPath)) {
      fs.copyFileSync(this.legacyDbPath, this.dbPath);
    }

    this.removeLeftoverTempFiles();
    this.openOrRecover();
    this.pruneNonGameSteamTools();
    this.migrateScheduleSeparation();
    this.clearLegacyFakeBio();
    this.scrubCorruptedAndMockCache();
    this.flushImmediate();
    fs.copyFileSync(this.dbPath, this.backupPath);
  }

  private get backupPath(): string {
    return `${this.dbPath}.bak`;
  }

  private removeLeftoverTempFiles(): void {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith('questa.db.tmp.')) fs.rmSync(path.join(dir, name), { force: true });
    }
  }

  /** Opens questa.db. A damaged file is set aside (never deleted) and the copy from the last good start is used. */
  private openOrRecover(): void {
    if (fs.existsSync(this.dbPath)) {
      if (this.tryOpen(this.dbPath)) return;
      fs.copyFileSync(this.dbPath, `${this.dbPath}.corrupt-${Date.now()}`);
      if (fs.existsSync(this.backupPath) && this.tryOpen(this.backupPath)) return;
    }
    this.db = new this.SQL.Database();
    this.migrate();
  }

  private tryOpen(filePath: string): boolean {
    const bytes = fs.readFileSync(filePath);
    // sql.js opens an empty file as a valid empty database, which would silently drop the library
    if (bytes.length === 0) return false;
    let candidate: Database | null = null;
    try {
      candidate = new this.SQL.Database(bytes);
      if (candidate.exec('PRAGMA quick_check')[0]?.values[0]?.[0] !== 'ok') throw new Error('damaged');
      this.db = candidate;
      this.migrate();
      return true;
    } catch {
      candidate?.close();
      return false;
    }
  }

  private clearLegacyFakeBio(): void {
    const profile = this.getProfile();
    if (profile.bio?.trim() === 'أرتب مكتبة Steam وأختم الألعاب لعبة وراء لعبة.') {
      this.saveProfile({ ...profile, bio: '' });
    }
  }

  private scrubCorruptedAndMockCache(): void {
    const cachedFriends = this.getFriendsCache();
    const realFriends = cachedFriends.filter(
      (f) =>
        !/^sample-/i.test(f.uid || '') &&
        !/فهد\s*[—–-]\s*صياد السولز|عمر\s*[—–-]\s*عشاق الإندي/.test(f.displayName || '')
    );
    if (realFriends.length !== cachedFriends.length) {
      this.saveFriendsCache(realFriends);
    }

    const profile = this.getProfile();
    if (Array.isArray(profile.steamShowcases) && profile.steamShowcases.length > 0) {
      const cleanedShowcases = profile.steamShowcases.filter((sc) => {
        if (/^recent activity$/i.test((sc.title || '').trim())) return false;
        if (
          sc.type === 'custom_info_box' &&
          sc.textLines?.some(
            (l) =>
              /^[><]+$/.test(l.trim()) ||
              /hours?\s+past\s+2\s+weeks/i.test(l) ||
              /^recent activity$/i.test(l.trim())
          )
        ) {
          return false;
        }
        return true;
      });
      if (cleanedShowcases.length !== profile.steamShowcases.length) {
        this.saveProfile({ ...profile, steamShowcases: cleanedShowcases });
      }
    }
  }

  private migrateScheduleSeparation(): void {
    const done = this.getKv<boolean>('schedule_split_migrated_v1', false);
    if (done) return;
    const all = this.getGames();
    const res = migrateAutoDumpedSchedule(all, 40);
    if (res.migrated) {
      this.replaceAllGames(res.games);
    }
    this.setKv('schedule_split_migrated_v1', true);
  }

  private pruneNonGameSteamTools(): void {
    const all = this.getGames();
    const excludeDemos = this.getSettings().excludeDemosAndTools ?? true;
    const cleaned = all.filter(
      (g) => !g.appId || !isNonGameSteamTool(g.appId, g.title, excludeDemos)
    );
    if (cleaned.length !== all.length) {
      this.replaceAllGames(cleaned);
    }
  }

  private migrate(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        app_id INTEGER,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_games_status_order ON games(status, sort_order);

      CREATE TABLE IF NOT EXISTS seasons (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        game_id TEXT NOT NULL,
        ended_at TEXT NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_ended ON sessions(ended_at);

      CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS store_cache (
        app_id INTEGER PRIMARY KEY,
        data_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS achievements_cache (
        app_id INTEGER PRIMARY KEY,
        data_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hltb_cache (
        cache_key TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );
    `);
  }

  private scheduleFlush(delayMs = 350): void {
    if (this.closed) return;
    this.flushDirty = true;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushAsync();
    }, delayMs);
  }

  async flushAsync(): Promise<void> {
    if (this.closed) return;
    if (this.flushInFlight) {
      this.flushDirty = true;
      return this.flushInFlight;
    }
    this.flushDirty = false;
    const snapshot = Buffer.from(this.db.export());
    const version = ++this.writeVersion;
    const isStillNewest = () => version === this.writeVersion;
    const run = writeAtomicFileAsync(this.dbPath, snapshot, isStillNewest)
      .catch(() => {
        // Fallback sync write if async rename hits transient Windows AV lock
        if (!this.closed && isStillNewest()) {
          try {
            writeAtomicFile(this.dbPath, snapshot);
          } catch {
            // Locked file or full disk: the data is still in memory, so try again shortly
            this.scheduleFlush(5000);
          }
        }
      })
      .finally(() => {
        this.flushInFlight = null;
        if (this.flushDirty && !this.closed && !this.flushTimer) {
          this.scheduleFlush();
        }
      });
    this.flushInFlight = run;
    return run;
  }

  flushImmediate(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.flushDirty = false;
    this.writeVersion++;
    const data = this.db.export();
    writeAtomicFile(this.dbPath, Buffer.from(data));
  }

  private transaction(work: () => void): void {
    if (this.inTransaction) return work();
    this.inTransaction = true;
    this.db.run('BEGIN TRANSACTION');
    try {
      work();
      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    } finally {
      this.inTransaction = false;
    }
  }

  /** One unreadable row must not stop the app from starting or hide the other rows. */
  private readRows<T>(sql: string): T[] {
    const stmt = this.db.prepare(sql);
    const results: T[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject() as { data_json: string };
      try {
        results.push(JSON.parse(row.data_json) as T);
      } catch {
        console.error('[Questa] Skipped an unreadable database row');
      }
    }
    stmt.free();
    return results;
  }

  close(): void {
    this.flushImmediate();
    this.closed = true;
    this.db.close();
  }

  getGames(): GameItem[] {
    return this.readRows<GameItem>('SELECT data_json FROM games ORDER BY sort_order ASC');
  }

  upsertGames(games: GameItem[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO games (id, app_id, title, status, sort_order, data_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        app_id = excluded.app_id,
        title = excluded.title,
        status = excluded.status,
        sort_order = excluded.sort_order,
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `);
    try {
      this.transaction(() => {
        for (const item of games) {
          const g: GameItem = {
            ...item,
            order: Number.isFinite(item.order) ? item.order : games.length,
            updatedAt: item.updatedAt || new Date().toISOString(),
          };
          stmt.run([
            g.id,
            g.appId ?? null,
            g.title,
            g.status,
            g.order,
            JSON.stringify(g),
            g.updatedAt,
          ]);
        }
      });
    } finally {
      stmt.free();
    }
    this.scheduleFlush();
  }

  replaceAllGames(games: GameItem[]): void {
    this.transaction(() => {
      this.db.run('DELETE FROM games');
      this.upsertGames(games);
    });
  }

  deleteGame(id: string): void {
    this.db.run('DELETE FROM games WHERE id = ?', [id]);
    this.scheduleFlush();
  }

  getSeasons(): Season[] {
    return this.readRows<Season>('SELECT data_json FROM seasons');
  }

  upsertSeason(season: Season): void {
    this.db.run(
      `INSERT INTO seasons (id, data_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      [season.id, JSON.stringify(season), season.updatedAt]
    );
    this.scheduleFlush();
  }

  deleteSeason(id: string): void {
    this.db.run('DELETE FROM seasons WHERE id = ?', [id]);
    this.scheduleFlush();
  }

  getSessions(): PlaySession[] {
    return this.readRows<PlaySession>('SELECT data_json FROM sessions ORDER BY ended_at DESC');
  }

  insertSession(session: PlaySession): void {
    this.db.run(
      `INSERT OR REPLACE INTO sessions (id, game_id, ended_at, data_json)
       VALUES (?, ?, ?, ?)`,
      [session.id, session.gameId, session.endedAt, JSON.stringify(session)]
    );
    this.scheduleFlush();
  }

  private getKv<T>(key: string, fallback: T): T {
    const stmt = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?');
    stmt.bind([key]);
    let val = fallback;
    if (stmt.step()) {
      const row = stmt.getAsObject() as { value_json: string };
      try {
        val = JSON.parse(row.value_json) as T;
      } catch {
        console.error(`[Questa] Unreadable "${key}" entry, using the default`);
      }
    }
    stmt.free();
    return val;
  }

  private setKv<T>(key: string, value: T): void {
    this.db.run(
      `INSERT INTO kv_store (key, value_json) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
      [key, JSON.stringify(value)]
    );
    this.scheduleFlush();
  }

  getProfile(): UserProfile {
    return { ...DEFAULT_PROFILE, ...this.getKv('profile', DEFAULT_PROFILE) };
  }

  saveProfile(profile: UserProfile): UserProfile {
    const next = { ...profile, updatedAt: new Date().toISOString() };
    this.setKv('profile', next);
    return next;
  }

  getSettings(): AppSettings {
    const saved = this.getKv('settings', DEFAULT_SETTINGS);
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      budget: { ...DEFAULT_BUDGET, ...(saved.budget ?? {}) },
    };
  }

  saveSettings(settings: AppSettings): AppSettings {
    this.setKv('settings', settings);
    return settings;
  }

  getFriendsCache(): FriendSummary[] {
    return this.getKv<FriendSummary[]>('friends_cache', []);
  }

  saveFriendsCache(friends: FriendSummary[]): void {
    this.setKv('friends_cache', friends);
  }

  getStoreCache(
    appId: number
  ): { genres: string[]; tags: string[]; heroUrl?: string; releaseYear?: number; metacritic?: number } | null {
    const stmt = this.db.prepare('SELECT data_json FROM store_cache WHERE app_id = ?');
    stmt.bind([appId]);
    let found: { genres: string[]; tags: string[]; heroUrl?: string; releaseYear?: number; metacritic?: number } | null = null;
    if (stmt.step()) {
      const row = stmt.getAsObject() as { data_json: string };
      found = JSON.parse(row.data_json);
    }
    stmt.free();
    return found;
  }

  setStoreCache(
    appId: number,
    data: { genres: string[]; tags: string[]; heroUrl?: string; releaseYear?: number; metacritic?: number }
  ): void {
    this.db.run(
      `INSERT OR REPLACE INTO store_cache (app_id, data_json, fetched_at) VALUES (?, ?, ?)`,
      [appId, JSON.stringify(data), new Date().toISOString()]
    );
    this.scheduleFlush();
  }

  getHltbCache(cacheKey: string): HltbEstimate | null {
    const stmt = this.db.prepare('SELECT data_json, fetched_at FROM hltb_cache WHERE cache_key = ?');
    stmt.bind([cacheKey]);
    let found: HltbEstimate | null = null;
    if (stmt.step()) {
      const row = stmt.getAsObject() as { data_json: string; fetched_at: string };
      const parsed = JSON.parse(row.data_json) as HltbEstimate;
      const ageMs = Date.now() - Date.parse(row.fetched_at);
      const maxAgeMs =
        parsed.source === 'hltb'
          ? 30 * 24 * 60 * 60 * 1000
          : 24 * 60 * 60 * 1000;
      if (Number.isFinite(ageMs) && ageMs < maxAgeMs) {
        found = parsed;
      }
    }
    stmt.free();
    return found;
  }

  setHltbCache(cacheKey: string, data: HltbEstimate): void {
    this.db.run(
      `INSERT OR REPLACE INTO hltb_cache (cache_key, data_json, fetched_at) VALUES (?, ?, ?)`,
      [cacheKey, JSON.stringify(data), data.fetchedAt || new Date().toISOString()]
    );
    this.scheduleFlush();
  }

  getAchievementsCache(appId: number, maxAgeMs = Infinity): AchievementItem[] | null {
    const stmt = this.db.prepare('SELECT data_json, fetched_at FROM achievements_cache WHERE app_id = ?');
    stmt.bind([appId]);
    let found: AchievementItem[] | null = null;
    if (stmt.step()) {
      const row = stmt.getAsObject() as { data_json: string; fetched_at: string };
      if (Date.now() - Date.parse(row.fetched_at) <= maxAgeMs) {
        found = JSON.parse(row.data_json) as AchievementItem[];
      }
    }
    stmt.free();
    return found;
  }

  setAchievementsCache(appId: number, items: AchievementItem[]): void {
    this.db.run(
      `INSERT OR REPLACE INTO achievements_cache (app_id, data_json, fetched_at) VALUES (?, ?, ?)`,
      [appId, JSON.stringify(items), new Date().toISOString()]
    );
    this.scheduleFlush();
  }

  exportPayload(): SyncPayload {
    return {
      profile: this.getProfile(),
      games: this.getGames(),
      seasons: this.getSeasons(),
      sessions: this.getSessions(),
      settings: this.getSettings(),
      exportedAt: new Date().toISOString(),
    };
  }

  /** All or nothing: a backup with a bad entry leaves the current data as it was. */
  importPayload(payload: SyncPayload): void {
    if (
      !payload ||
      typeof payload !== 'object' ||
      !Array.isArray(payload.games) ||
      !payload.games.every((g) => g && typeof g.id === 'string' && typeof g.title === 'string')
    ) {
      throw new UserFacingError(
        'هذا الملف ليس نسخة احتياطية من كويستا.',
        'This file does not contain a Questa backup'
      );
    }
    this.transaction(() => {
      if (payload.profile) this.saveProfile(payload.profile);
      this.replaceAllGames(payload.games);
      if (Array.isArray(payload.seasons)) {
        this.db.run('DELETE FROM seasons');
        for (const s of payload.seasons) this.upsertSeason(s);
      }
      if (Array.isArray(payload.sessions)) {
        this.db.run('DELETE FROM sessions');
        for (const s of payload.sessions) this.insertSession(s);
      }
      if (payload.settings) {
        const current = this.getSettings();
        this.saveSettings({ ...current, ...payload.settings });
      }
    });
    this.flushImmediate();
  }
}
