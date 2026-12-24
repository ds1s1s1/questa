import { isGameInSchedule, type GameItem, type UserProfile } from '@khatma/shared';

export const CLOUD_GAME_LIMIT = 350;

const CLOUD_ORDER = { playing: 0, side: 1, up_next: 2, on_hold: 3, completed: 4, dropped: 5 } as const;

/** The schedule first, then the newest completions. Library-only games stay on this PC: the website would list them as scheduled. */
export function gamesForCloud(games: GameItem[]): GameItem[] {
  return games
    .filter((g) => g.status !== 'up_next' || isGameInSchedule(g))
    .sort(
      (a, b) =>
        CLOUD_ORDER[a.status] - CLOUD_ORDER[b.status] ||
        (a.status === 'completed'
          ? (b.completedAt ?? '').localeCompare(a.completedAt ?? '')
          : a.order - b.order)
    )
    .slice(0, CLOUD_GAME_LIMIT);
}

/** The cloud accepts web links only. A picture from this PC (data: or questa-media:) is not sent. */
export function webUrl(value?: string): string {
  return value && value.length <= 512 && /^https?:\/\//.test(value) ? value : '';
}

function filled<T extends object>(remote: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(remote).filter(([, v]) => v !== undefined && v !== null && v !== '')
  ) as Partial<T>;
}

/** Takes games that are newer in the cloud. An empty field there never erases a value here. Same array back if nothing changed. */
export function mergeRemoteGames(
  local: GameItem[],
  remote: Array<Partial<GameItem> & { id: string }>
): GameItem[] {
  const newer = new Map(remote.map((g) => [g.id, g]));
  let changed = false;
  const next = local.map((game) => {
    const r = newer.get(game.id);
    if (!r?.updatedAt || r.updatedAt <= game.updatedAt) return game;
    changed = true;
    const merged: GameItem = { ...game, ...filled(r) };
    merged.playtimeMinutes = Math.max(game.playtimeMinutes, r.playtimeMinutes ?? 0);
    // The cloud has one note field; a completed game sends its memory note there
    if (merged.whereLeftOff === game.memoryNote) merged.whereLeftOff = game.whereLeftOff;
    if (merged.status === 'completed') merged.completedAt ??= r.updatedAt;
    return merged;
  });
  return changed ? next : local;
}

export function mergeRemoteProfile(local: UserProfile, remote: Partial<UserProfile>): UserProfile {
  if (!remote.updatedAt || remote.updatedAt <= local.updatedAt) return local;
  return { ...local, ...filled(remote) };
}
