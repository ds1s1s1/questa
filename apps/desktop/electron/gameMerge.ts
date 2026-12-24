import { isGameInSchedule, type GameItem } from '@khatma/shared';
import { isNonGameSteamTool } from './steamLocal.js';

type StoreDetails = { genres: string[]; tags: string[]; heroUrl?: string } | null;

export interface MergeOptions {
  /** 'local' = scan of the installed games, 'api' = the whole Steam library */
  source: 'local' | 'api';
  hiddenAppIds: Set<number>;
  excludeDemos: boolean;
  getStoreDetails: (appId: number) => StoreDetails;
}

/** The game the tray, the reminder and Discord talk about: the current one, or the next one in the schedule. */
export function pickNowPlaying(games: GameItem[]): GameItem | undefined {
  return (
    games.find((g) => g.status === 'playing') ??
    games
      .filter((g) => g.status === 'up_next' && isGameInSchedule(g))
      .sort((a, b) => a.order - b.order)[0]
  );
}

export function mergeGames(current: GameItem[], incoming: GameItem[], options: MergeOptions): GameItem[] {
  const isFiltered = (g: GameItem): boolean =>
    Boolean(g.appId) &&
    (options.hiddenAppIds.has(g.appId!) || isNonGameSteamTool(g.appId!, g.title, options.excludeDemos));
  // Hiding a finished game in Steam is common. It must not erase the completion, rating or notes kept here.
  const hasUserHistory = (g: GameItem): boolean =>
    g.status === 'completed' || Boolean(g.rating || g.memoryNote || g.whereLeftOff);

  const existing = current.filter((g) => !isFiltered(g) || hasUserHistory(g));
  const byId = new Map(existing.map((g) => [g.id, g]));
  let maxOrder = existing.reduce((m, g) => Math.max(m, g.order), 0);
  const now = new Date().toISOString();

  if (options.source === 'local' && incoming.length > 0) {
    const installed = new Set(incoming.map((g) => g.id));
    for (const g of existing) {
      if (g.isInstalled && !installed.has(g.id)) {
        byId.set(g.id, { ...g, isInstalled: false, sizeOnDiskBytes: 0, updatedAt: now });
      }
    }
  }

  for (const item of incoming) {
    if (isFiltered(item)) continue;
    const details = item.appId ? options.getStoreDetails(item.appId) : null;
    const prev = byId.get(item.id);
    if (prev) {
      byId.set(item.id, {
        ...prev,
        isInstalled: options.source === 'local' ? true : prev.isInstalled,
        installDir: item.installDir ?? prev.installDir,
        executableName: item.executableName ?? prev.executableName,
        sizeOnDiskBytes: item.sizeOnDiskBytes || prev.sizeOnDiskBytes,
        playtimeMinutes: Math.max(prev.playtimeMinutes, item.playtimeMinutes),
        genres: details?.genres ?? prev.genres,
        tags: details?.tags ?? prev.tags,
        heroUrl: details?.heroUrl ?? prev.heroUrl,
        updatedAt: now,
      });
    } else {
      maxOrder += 1;
      byId.set(item.id, {
        ...item,
        inSchedule: item.inSchedule ?? false,
        order: maxOrder,
        genres: details?.genres ?? item.genres,
        tags: details?.tags ?? item.tags,
        heroUrl: details?.heroUrl ?? item.heroUrl,
      });
    }
  }

  return Array.from(byId.values());
}
