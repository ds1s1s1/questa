import type { GameItem, HltbSource } from '@khatma/shared';
import { fetchSteamStoreDetails } from './steamApi.js';

export interface HltbEstimate {
  mainHours: number;
  extrasHours: number;
  completionistHours: number;
  source: HltbSource;
  fetchedAt: string;
}

const MAX_CONCURRENCY = 2;
const REQUEST_TIMEOUT_MS = 7500;
const HLTB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface HltbAuthCache {
  searchPath: string;
  token: string;
  fetchedAtMs: number;
}

let cachedHltbAuth: HltbAuthCache | null = null;
let authRefreshPromise: Promise<HltbAuthCache | null> | null = null;
let authFailedAtMs = 0;

export function normalizeGameTitleForHltb(title: string): string {
  return (title || '')
    .replace(/[™®©]/g, '')
    .replace(
      /\b(GOTY|Game of the Year|Definitive Edition|Enhanced Edition|Director'?s Cut|Complete Edition|Remastered|HD Collection|Steam Edition)\b/gi,
      ''
    )
    .replace(/[:\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateHoursHeuristic(
  title: string,
  genres: string[],
  tags: string[]
): { mainHours: number; extrasHours: number; completionistHours: number } {
  const haystack = `${title} ${genres.join(' ')} ${tags.join(' ')}`.toLowerCase();
  if (/rpg|jrpg|open world|souls|elden|witcher|skyrim|fallout|persona|baldur/.test(haystack)) {
    return { mainHours: 38, extrasHours: 64, completionistHours: 105 };
  }
  if (/strategy|4x|simulation|city builder|management|grand strategy/.test(haystack)) {
    return { mainHours: 28, extrasHours: 55, completionistHours: 95 };
  }
  if (/metroidvania|roguelike|roguelite|action adventure|adventure/.test(haystack)) {
    return { mainHours: 16, extrasHours: 26, completionistHours: 42 };
  }
  if (/puzzle|visual novel|indie|platformer|horror|walking simulator/.test(haystack)) {
    return { mainHours: 7, extrasHours: 10, completionistHours: 15 };
  }
  if (/shooter|fps|action|fighting|racing/.test(haystack)) {
    return { mainHours: 11, extrasHours: 18, completionistHours: 32 };
  }
  return { mainHours: 14, extrasHours: 22, completionistHours: 36 };
}

function secondsToHours(sec?: number): number | undefined {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return undefined;
  return Number(Math.max(0.5, sec / 3600).toFixed(1));
}

async function fetchTextWithTimeout(url: string, headers: Record<string, string>): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dynamically discovers HLTB's active search endpoint & anti-CSRF token from howlongtobeat.com.
 */
export async function discoverHltbAuth(force = false): Promise<HltbAuthCache | null> {
  if (!force && cachedHltbAuth && Date.now() - cachedHltbAuth.fetchedAtMs < 15 * 60 * 1000) {
    return cachedHltbAuth;
  }
  if (authRefreshPromise) return authRefreshPromise;
  // The site is down or blocks us: do not ask again for every game in the queue
  if (Date.now() - authFailedAtMs < 10 * 60 * 1000) return null;

  authRefreshPromise = (async () => {
    try {
      let searchPath = cachedHltbAuth?.searchPath || '/api/search/site';

      // Try fast init against known/cached path first
      const tryInit = async (pathCandidate: string): Promise<string | null> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
          const r = await fetch(`https://howlongtobeat.com${pathCandidate}/init?t=${Date.now()}`, {
            signal: controller.signal,
            headers: {
              'User-Agent': HLTB_UA,
              Referer: 'https://howlongtobeat.com/',
            },
          });
          if (!r.ok) return null;
          const j = (await r.json()) as { token?: string };
          return typeof j.token === 'string' && j.token.length > 4 ? j.token : null;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      };

      let token = await tryInit(searchPath);

      // If default path changed on HLTB, scrape active Next.js chunk to discover current path
      if (!token) {
        const homeHtml = await fetchTextWithTimeout('https://howlongtobeat.com/', {
          'User-Agent': HLTB_UA,
        });
        if (homeHtml) {
          const scripts = [...homeHtml.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g)].map(
            (m) => m[1]
          );
          for (const scriptRel of scripts.slice(0, 12)) {
            const js = await fetchTextWithTimeout(`https://howlongtobeat.com${scriptRel}`, {
              'User-Agent': HLTB_UA,
            });
            if (!js) continue;
            const initHit = js.match(/(\/api\/[a-zA-Z0-9_/-]+)\/init/);
            if (initHit?.[1]) {
              searchPath = initHit[1];
              token = await tryInit(searchPath);
              if (token) break;
            }
          }
        }
      }

      if (!token) {
        authFailedAtMs = Date.now();
        return null;
      }
      cachedHltbAuth = { searchPath, token, fetchedAtMs: Date.now() };
      return cachedHltbAuth;
    } finally {
      authRefreshPromise = null;
    }
  })();

  return authRefreshPromise;
}

export function scoreHltbMatch(queryClean: string, candidateName: string): number {
  const q = queryClean.toLowerCase();
  const c = normalizeGameTitleForHltb(candidateName).toLowerCase();
  if (!c) return 0;
  if (c === q) return 100;
  if (c.startsWith(q) || q.startsWith(c)) return 85;
  const qWords = new Set(q.split(' ').filter(Boolean));
  const cWords = new Set(c.split(' ').filter(Boolean));
  let overlap = 0;
  for (const w of qWords) if (cWords.has(w)) overlap++;
  const union = new Set([...qWords, ...cWords]).size || 1;
  return Math.round((overlap / union) * 80);
}

export async function queryHowLongToBeat(title: string): Promise<{
  mainHours: number;
  extrasHours: number;
  completionistHours: number;
} | null> {
  const cleanTitle = normalizeGameTitleForHltb(title);
  if (!cleanTitle) return null;

  const execSearch = async (auth: HltbAuthCache) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const searchTerms = cleanTitle.split(' ').filter(Boolean).slice(0, 8);
      return await fetch(`https://howlongtobeat.com${auth.searchPath}`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': HLTB_UA,
          Referer: 'https://howlongtobeat.com/',
          Origin: 'https://howlongtobeat.com',
          'x-auth-token': auth.token,
        },
        body: JSON.stringify({
          searchType: 'games',
          searchTerms,
          searchPage: 1,
          size: 8,
          searchOptions: {
            games: {
              userId: 0,
              platform: '',
              sortCategory: 'popular',
              rangeCategory: 'main',
              rangeTime: { min: null, max: null },
              gameplay: { perspective: '', flow: '', genre: '', difficulty: '' },
              rangeYear: { min: '', max: '' },
              modifier: '',
            },
            users: { sortCategory: 'postcount' },
            lists: { sortCategory: 'follows' },
            filter: '',
            sort: 0,
            randomizer: 0,
          },
          useCache: true,
        }),
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let auth = await discoverHltbAuth(false);
    if (!auth) return null;

    let res = await execSearch(auth);
    if (res.status === 403) {
      auth = await discoverHltbAuth(true);
      if (!auth) return null;
      res = await execSearch(auth);
    }
    if (!res.ok) return null;

    const json = (await res.json()) as {
      data?: Array<{
        game_name?: string;
        comp_main?: number;
        comp_plus?: number;
        comp_100?: number;
      }>;
    };

    const hits = json.data ?? [];
    if (hits.length === 0) return null;

    const scored = hits
      .map((h) => ({ hit: h, score: scoreHltbMatch(cleanTitle, h.game_name ?? '') }))
      .sort((a, b) => b.score - a.score);

    const bestEntry = scored[0];
    if (!bestEntry || bestEntry.score < 40) return null;
    const best = bestEntry.hit;

    const main = secondsToHours(best.comp_main);
    const extras = secondsToHours(best.comp_plus);
    const comp100 = secondsToHours(best.comp_100);
    if (!main && !extras && !comp100) return null;

    const safeMain = main ?? (extras ? Number((extras / 1.35).toFixed(1)) : 10);
    return {
      mainHours: safeMain,
      extrasHours: extras ?? Number((safeMain * 1.35).toFixed(1)),
      completionistHours: comp100 ?? Number((safeMain * 2.0).toFixed(1)),
    };
  } catch {
    return null;
  }
}

export interface HydratorStoreAdapter {
  getHltbCache: (cacheKey: string) => HltbEstimate | null;
  setHltbCache: (cacheKey: string, data: HltbEstimate) => void;
  getStoreCache: (
    appId: number
  ) => {
    genres: string[];
    tags: string[];
    heroUrl?: string;
    releaseYear?: number;
    metacritic?: number;
  } | null;
  setStoreCache: (
    appId: number,
    data: {
      genres: string[];
      tags: string[];
      heroUrl?: string;
      releaseYear?: number;
      metacritic?: number;
    }
  ) => void;
}

export class MetadataHydrator {
  private readonly inflight = new Set<string>();
  private readonly queue: Array<{ game: GameItem; force: boolean }> = [];
  private activeCount = 0;

  constructor(
    private readonly store: HydratorStoreAdapter,
    private readonly onGameHydrated: (patch: Partial<GameItem> & { id: string }) => void
  ) {}

  enqueue(games: GameItem[], force = false): void {
    for (const game of games) {
      if (this.inflight.has(game.id)) continue;
      if (!force && game.hltbUpdatedAt && game.hltbSource === 'hltb' && game.hltbMainHours) {
        const ageDays = (Date.now() - Date.parse(game.hltbUpdatedAt)) / (1000 * 60 * 60 * 24);
        if (Number.isFinite(ageDays) && ageDays < 30) continue;
      }
      this.inflight.add(game.id);
      this.queue.push({ game, force });
    }
    this.drain();
  }

  async hydrateOneNow(game: GameItem, force = true): Promise<Partial<GameItem> & { id: string }> {
    const patch = await this.processGame(game, force);
    this.onGameHydrated(patch);
    return patch;
  }

  private drain(): void {
    while (this.activeCount < MAX_CONCURRENCY && this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.activeCount += 1;
      void this.processGame(next.game, next.force)
        .then((patch) => {
          this.onGameHydrated(patch);
        })
        .catch(() => {
          // Swallow individual hydration failures to never stall queue
        })
        .finally(() => {
          this.inflight.delete(next.game.id);
          this.activeCount -= 1;
          setTimeout(() => this.drain(), 260);
        });
    }
  }

  private async processGame(
    game: GameItem,
    force: boolean
  ): Promise<Partial<GameItem> & { id: string }> {
    let genres = game.genres;
    let tags = game.tags;
    let heroUrl = game.heroUrl;
    let releaseYear = game.releaseYear;
    let metacritic = game.metacritic;

    if (game.appId) {
      const cachedStore = this.store.getStoreCache(game.appId);
      if (cachedStore) {
        genres = cachedStore.genres;
        tags = cachedStore.tags;
        heroUrl = cachedStore.heroUrl ?? heroUrl;
        releaseYear = cachedStore.releaseYear ?? releaseYear;
        metacritic = cachedStore.metacritic ?? metacritic;
      } else {
        const details = await fetchSteamStoreDetails(game.appId);
        if (details) {
          this.store.setStoreCache(game.appId, details);
          genres = details.genres;
          tags = details.tags;
          heroUrl = details.heroUrl ?? heroUrl;
          releaseYear = details.releaseYear ?? releaseYear;
          metacritic = details.metacritic ?? metacritic;
        }
      }
    }

    const cacheKey = game.appId
      ? `app-${game.appId}`
      : `title-${normalizeGameTitleForHltb(game.title).toLowerCase()}`;
    let estimate: HltbEstimate | null = force ? null : this.store.getHltbCache(cacheKey);

    if (!estimate) {
      const remote = await queryHowLongToBeat(game.title);
      const nowIso = new Date().toISOString();
      if (remote) {
        estimate = { ...remote, source: 'hltb', fetchedAt: nowIso };
      } else if (game.hltbSource === 'hltb' && game.hltbMainHours) {
        // Offline or not found this time: real hours beat a new guess
        estimate = {
          mainHours: game.hltbMainHours,
          extrasHours: game.hltbExtrasHours ?? game.hltbMainHours,
          completionistHours: game.hltbCompletionistHours ?? game.hltbMainHours,
          source: 'hltb',
          fetchedAt: game.hltbUpdatedAt ?? nowIso,
        };
      } else {
        const fallback = estimateHoursHeuristic(game.title, genres, tags);
        estimate = { ...fallback, source: 'heuristic', fetchedAt: nowIso };
      }
      this.store.setHltbCache(cacheKey, estimate);
    }

    return {
      id: game.id,
      genres,
      tags,
      heroUrl,
      releaseYear,
      metacritic,
      hltbMainHours: estimate.mainHours,
      hltbExtrasHours: estimate.extrasHours,
      hltbCompletionistHours: estimate.completionistHours,
      hltbSource: estimate.source,
      hltbUpdatedAt: estimate.fetchedAt,
      updatedAt: new Date().toISOString(),
    };
  }
}

/** Adds fetched metadata to the game as it is now; the player may have edited it while it was queued. */
export function applyHydration(game: GameItem, patch: Partial<GameItem>): GameItem {
  const next = { ...game, ...patch };
  const byStyle = {
    main: next.hltbMainHours,
    extras: next.hltbExtrasHours,
    completionist: next.hltbCompletionistHours,
  };
  return {
    ...next,
    hltbSource: game.manualEstimatedHours ? 'manual' : next.hltbSource,
    estimatedHours:
      game.manualEstimatedHours ?? byStyle[game.completionStyle || 'main'] ?? game.estimatedHours,
  };
}
