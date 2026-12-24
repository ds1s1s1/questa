import type {
  CompletionStyle,
  DiskPreDownloadAdvice,
  FranchiseViolation,
  GameItem,
  GameStatus,
  LanguageCode,
  ScheduledGameEntry,
  WeeklyScheduleBudget,
} from './types.js';

const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDisplayDate(isoDate: string, lang: LanguageCode = 'ar'): string {
  const m = localDateKey(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  if (lang === 'ar') {
    return `${day} ${AR_MONTHS[monthIdx]} ${year}`;
  }
  return `${EN_MONTHS[monthIdx]} ${day}, ${year}`;
}

const EN_MONTH_INDEX: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

/**
 * Normalizes Steam English "last played" labels (e.g. "25 Nov", "Nov 25", "27 Nov, 2026")
 * into clean localized Arabic or English dates to prevent RTL BiDi scrambling.
 */
export function formatSteamLastPlayed(raw?: string, lang: LanguageCode = 'ar'): string {
  const clean = (raw || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  // Pattern 1: "25 Nov" or "25 Nov, 2026"
  const dmy = clean.match(/^(\d{1,2})\s+([A-Za-z]{3,9})(?:,?\s*(\d{4}))?$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mIdx = EN_MONTH_INDEX[dmy[2].toLowerCase()];
    const yr = dmy[3] ? ` ${dmy[3]}` : '';
    if (mIdx !== undefined && day >= 1 && day <= 31) {
      return lang === 'ar'
        ? `${day} ${AR_MONTHS[mIdx]}${yr}`
        : `${EN_MONTHS[mIdx]} ${day}${yr ? `, ${dmy[3]}` : ''}`;
    }
  }

  // Pattern 2: "Nov 25" or "Nov 25, 2026"
  const mdy = clean.match(/^([A-Za-z]{3,9})\s+(\d{1,2})(?:,?\s*(\d{4}))?$/);
  if (mdy) {
    const mIdx = EN_MONTH_INDEX[mdy[1].toLowerCase()];
    const day = Number(mdy[2]);
    const yr = mdy[3] ? ` ${mdy[3]}` : '';
    if (mIdx !== undefined && day >= 1 && day <= 31) {
      return lang === 'ar'
        ? `${day} ${AR_MONTHS[mIdx]}${yr}`
        : `${EN_MONTHS[mIdx]} ${day}${yr ? `, ${mdy[3]}` : ''}`;
    }
  }

  return clean;
}

export const DEFAULT_BUDGET: WeeklyScheduleBudget = {
  weekdayHours: 2,
  weekendHours: 4.5,
  weekendDays: [5, 6],
  dailyHours: [2, 2, 2, 2, 2, 4.5, 4.5],
};

export function getPlayedHours(game: GameItem): number {
  return Number((Math.max(0, game.playtimeMinutes || 0) / 60).toFixed(1));
}

export function getTargetHours(
  game: GameItem,
  defaultStyle?: CompletionStyle
): number {
  if (
    typeof game.manualEstimatedHours === 'number' &&
    Number.isFinite(game.manualEstimatedHours) &&
    game.manualEstimatedHours > 0
  ) {
    return Number(game.manualEstimatedHours.toFixed(1));
  }

  const style: CompletionStyle = game.completionStyle || defaultStyle || 'main';
  const main = positive(game.hltbMainHours);
  const estimate = positive(game.estimatedHours) ?? 12;
  let chosen: number;
  if (style === 'main') {
    chosen = main ?? estimate;
  } else if (style === 'extras') {
    chosen = positive(game.hltbExtrasHours) ?? (main ? main * 1.4 : estimate);
  } else {
    chosen = positive(game.hltbCompletionistHours) ?? (main ? main * 2.1 : estimate);
  }

  return Number(Math.max(0.5, chosen).toFixed(1));
}

/** HowLongToBeat reports 0 for a missing time, so 0 means "unknown", not "no time needed". */
function positive(value?: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function getRemainingHours(
  game: GameItem,
  defaultStyle?: CompletionStyle
): number {
  const played = Math.max(0, game.playtimeMinutes || 0) / 60;
  const target = getTargetHours(game, defaultStyle);
  return Number(Math.max(0, target - played).toFixed(1));
}

export function isNearFinish(
  game: GameItem,
  defaultStyle?: CompletionStyle
): boolean {
  if (game.status === 'completed') return false;
  if ((game.playtimeMinutes || 0) <= 0) return false;
  const played = game.playtimeMinutes / 60;
  const target = getTargetHours(game, defaultStyle);
  return played >= target;
}

export function getProgressPercent(
  game: GameItem,
  defaultStyle?: CompletionStyle
): number {
  if (game.status === 'completed') return 100;
  const playedHours = Math.max(0, game.playtimeMinutes || 0) / 60;
  const target = getTargetHours(game, defaultStyle);
  return Math.min(99, Math.round((playedHours / target) * 100));
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Local calendar day (YYYY-MM-DD) of a time stamp. A plain date or unreadable text is returned unchanged. */
export function localDateKey(value: Date | string): string {
  if (typeof value === 'string' && !value.includes('T')) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : toIsoDate(date);
}

export function getDailyHours(dayOfWeek: number, budget: WeeklyScheduleBudget): number {
  if (Array.isArray(budget.dailyHours) && budget.dailyHours.length === 7) {
    const totalWeek = budget.dailyHours.reduce((sum, h) => sum + Math.max(0, Number(h) || 0), 0);
    if (totalWeek > 0) {
      return Math.max(0, Number(budget.dailyHours[dayOfWeek]) || 0);
    }
  }
  const isWeekend = (budget.weekendDays ?? DEFAULT_BUDGET.weekendDays).includes(dayOfWeek);
  const raw = isWeekend ? budget.weekendHours : budget.weekdayHours;
  return Math.max(0.25, raw || 1);
}

export function estimateRemainingSessions(
  remainingHours: number,
  budget: WeeklyScheduleBudget = DEFAULT_BUDGET
): number {
  if (remainingHours <= 0) return 0;
  let activeDays = 0;
  let totalHours = 0;
  for (let d = 0; d < 7; d++) {
    const h = getDailyHours(d, budget);
    if (h > 0) {
      activeDays += 1;
      totalHours += h;
    }
  }
  const avgSession = activeDays > 0 ? totalHours / activeDays : 2;
  return Math.max(1, Math.ceil(remainingHours / Math.max(0.5, avgSession)));
}

export function isGameInSchedule(game: GameItem): boolean {
  if (game.status === 'completed' || game.status === 'dropped' || game.status === 'on_hold') {
    return false;
  }
  if (game.status === 'playing' || game.status === 'side') return true;
  return game.inSchedule !== false;
}

/**
 * One-time migration for libraries where > 40 Steam games were auto-dumped into the active schedule.
 * Preserves games explicitly marked playing, side, completed, or dropped.
 */
export function migrateAutoDumpedSchedule(
  games: GameItem[],
  threshold = 40
): { games: GameItem[]; migrated: boolean } {
  const autoDumpedCandidates = games.filter(
    (g) => g.status === 'up_next' && g.inSchedule !== false
  );
  if (autoDumpedCandidates.length <= threshold) {
    return { games, migrated: false };
  }
  const now = new Date().toISOString();
  const next = games.map((g) => {
    if (g.status === 'playing' || g.status === 'side' || g.status === 'completed' || g.status === 'dropped') {
      return { ...g, inSchedule: true };
    }
    if (g.status === 'up_next' || g.status === 'on_hold') {
      return { ...g, inSchedule: false, updatedAt: now };
    }
    return g;
  });
  return { games: next, migrated: true };
}

/**
 * Smart Anti-Burnout starter plan picker: selects up to `count` diverse library games
 * (preferring installed + varied genres + mix of short & medium runtimes).
 */
export function suggestStarterSchedule(games: GameItem[], count = 5): GameItem[] {
  const candidates = games.filter(
    (g) => g.status !== 'completed' && g.status !== 'dropped' && !isGameInSchedule(g)
  );
  if (candidates.length === 0) return games;

  const sorted = candidates.slice().sort((a, b) => {
    if (a.isInstalled !== b.isInstalled) return a.isInstalled ? -1 : 1;
    const ra = getRemainingHours(a);
    const rb = getRemainingHours(b);
    return ra - rb;
  });

  const chosen: GameItem[] = [];
  const usedGenres = new Set<string>();

  for (const g of sorted) {
    if (chosen.length >= count) break;
    const primaryGenre = (g.genres[0] || '').toLowerCase();
    if (!primaryGenre || !usedGenres.has(primaryGenre) || chosen.length >= sorted.length - 1) {
      chosen.push(g);
      if (primaryGenre) usedGenres.add(primaryGenre);
    }
  }
  for (const g of sorted) {
    if (chosen.length >= count) break;
    if (!chosen.some((c) => c.id === g.id)) chosen.push(g);
  }

  const chosenIds = new Map<string, number>();
  chosen.forEach((g, idx) => chosenIds.set(g.id, idx + 1));
  const now = new Date().toISOString();
  const hasPlaying = games.some((g) => g.status === 'playing');

  return games.map((g) => {
    const rank = chosenIds.get(g.id);
    if (!rank) return g;
    return {
      ...g,
      inSchedule: true,
      status: !hasPlaying && rank === 1 ? ('playing' as GameStatus) : ('up_next' as GameStatus),
      order: rank,
      updatedAt: now,
    };
  });
}

export function calculateSchedule(
  games: GameItem[],
  budget: WeeklyScheduleBudget = DEFAULT_BUDGET,
  startDate: Date = new Date(),
  defaultStyle?: CompletionStyle
): ScheduledGameEntry[] {
  const activeStatuses = new Set(['playing', 'side', 'up_next']);
  const priorityWeight: Record<string, number> = {
    playing: 0,
    side: 1,
    up_next: 2,
  };

  const ordered = games
    .filter((g) => activeStatuses.has(g.status) && isGameInSchedule(g))
    .slice()
    .sort((a, b) => {
      const pa = priorityWeight[a.status] ?? 9;
      const pb = priorityWeight[b.status] ?? 9;
      if (pa !== pb) return pa - pb;
      return a.order - b.order;
    });

  let cursor = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate()
  );
  let remainingCapacityToday = getDailyHours(cursor.getDay(), budget);

  const entries: ScheduledGameEntry[] = [];

  ordered.forEach((game, idx) => {
    const targetHours = getTargetHours(game, defaultStyle);
    const playedHours = getPlayedHours(game);
    const remainingHours = getRemainingHours(game, defaultStyle);
    const nearFinish = isNearFinish(game, defaultStyle);
    const remainingSessions = estimateRemainingSessions(remainingHours, budget);

    let hoursLeft = remainingHours;
    let daysRequired = remainingHours === 0 ? 0 : 1;
    let guardDays = 0;

    // Start on the first day that still has play time (every budget has at least one such day a week)
    while (hoursLeft > 0 && remainingCapacityToday <= 0.001) {
      cursor = addDays(cursor, 1);
      remainingCapacityToday = getDailyHours(cursor.getDay(), budget);
    }
    const startCursor = new Date(cursor.getTime());

    while (hoursLeft > 0.001 && guardDays < 3650) {
      if (remainingCapacityToday <= 0.001) {
        cursor = addDays(cursor, 1);
        daysRequired += 1;
        guardDays += 1;
        remainingCapacityToday = getDailyHours(cursor.getDay(), budget);
        continue;
      }
      const consume = Math.min(hoursLeft, remainingCapacityToday);
      hoursLeft -= consume;
      remainingCapacityToday -= consume;
    }

    entries.push({
      game,
      rank: idx + 1,
      targetHours,
      playedHours,
      remainingHours,
      nearFinish,
      remainingSessions,
      progressPercent: getProgressPercent(game, defaultStyle),
      projectedStartDate: toIsoDate(startCursor),
      projectedEndDate: toIsoDate(cursor),
      daysRequired,
    });
  });

  return entries;
}

/**
 * Puts the shown games in a new order. They only trade places with each other, so sorting a
 * filtered or searched list never moves those games ahead of the ones the filter hides.
 */
export function applyVisibleOrder(
  games: GameItem[],
  shownInNewOrder: GameItem[],
  nowIso: string = new Date().toISOString()
): GameItem[] {
  const shown = new Set(shownInNewOrder.map((g) => g.id));
  let next = 0;
  return games
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((g) => (shown.has(g.id) ? shownInNewOrder[next++] : g))
    .map((g, i) => (g.order === i + 1 ? g : { ...g, order: i + 1, updatedAt: nowIso }));
}

/**
 * Drag result on a page that shows the whole schedule: the first game becomes the one being played.
 * Games outside the schedule and games that did not move come back untouched.
 */
export function applyScheduleOrder(
  games: GameItem[],
  scheduleInNewOrder: GameItem[],
  nowIso: string = new Date().toISOString()
): GameItem[] {
  const position = new Map(scheduleInNewOrder.map((g, i) => [g.id, i]));
  return applyVisibleOrder(games, scheduleInNewOrder, nowIso).map((g) => {
    const i = position.get(g.id);
    if (i === undefined) return g;
    const status = i === 0 ? 'playing' : i === 1 && g.status === 'side' ? 'side' : 'up_next';
    return g.status === status ? g : { ...g, status, updatedAt: nowIso };
  });
}

export type SwipeTriageDirection = 'right' | 'up' | 'down' | 'left';

/**
 * Pure Backlog Swipe Triage state transition:
 * - right: Active Queue (`up_next`, promoted near top)
 * - up: Completed (`completed` -> Hall of Fame)
 * - down: Keep in Backlog (`on_hold` / Someday)
 * - left: Hide / Archive (removes from active array & returns hiddenAppId if present)
 */
export function applySwipeTriageAction(
  games: GameItem[],
  gameId: string,
  direction: SwipeTriageDirection,
  nowIso: string = new Date().toISOString()
): { games: GameItem[]; hiddenAppId?: number } {
  const target = games.find((g) => g.id === gameId);
  if (!target) return { games };

  if (direction === 'left') {
    return {
      games: games.filter((g) => g.id !== gameId),
      hiddenAppId: target.appId,
    };
  }

  if (direction === 'up') {
    return {
      games: games.map((g) =>
        g.id === gameId
          ? {
              ...g,
              status: 'completed' as GameStatus,
              completedAt: g.completedAt ?? nowIso,
              updatedAt: nowIso,
            }
          : g
      ),
    };
  }

  if (direction === 'down') {
    return {
      games: games.map((g) =>
        g.id === gameId
          ? { ...g, status: 'on_hold' as GameStatus, updatedAt: nowIso }
          : g
      ),
    };
  }

  // direction === 'right': promote to top of up_next
  const minUpNextOrder = games
    .filter((g) => g.status === 'up_next')
    .reduce((min, g) => Math.min(min, g.order), 1);

  return {
    games: games.map((g) => {
      if (g.id === gameId) {
        return {
          ...g,
          status: 'up_next' as GameStatus,
          inSchedule: true,
          order: Math.max(1, minUpNextOrder),
          updatedAt: nowIso,
        };
      }
      if (g.status === 'up_next') {
        return { ...g, order: g.order + 1, updatedAt: nowIso };
      }
      return g;
    }),
  };
}

export function applyAntiBurnoutOrder(games: GameItem[]): GameItem[] {
  const queue = games.filter((g) => g.status === 'up_next' && isGameInSchedule(g));
  if (queue.length <= 2) return games;

  const longThreshold = 30;
  const pool = queue.slice().sort((a, b) => a.order - b.order);
  const arranged: GameItem[] = [];

  while (pool.length > 0) {
    const prev = arranged[arranged.length - 1];
    const prevWasLong = prev ? getRemainingHours(prev) >= longThreshold : false;
    const prevGenre = prev?.genres[0]?.toLowerCase() ?? '';

    let pickIndex = -1;
    if (prev) {
      if (prevWasLong) {
        pickIndex = pool.findIndex(
          (g) =>
            getRemainingHours(g) < longThreshold &&
            (g.genres[0]?.toLowerCase() ?? '') !== prevGenre
        );
        if (pickIndex === -1) {
          pickIndex = pool.findIndex((g) => getRemainingHours(g) < longThreshold);
        }
      }
      if (pickIndex === -1 && prevGenre) {
        pickIndex = pool.findIndex(
          (g) => (g.genres[0]?.toLowerCase() ?? '') !== prevGenre
        );
      }
    }

    if (pickIndex === -1) pickIndex = 0;
    arranged.push(pool.splice(pickIndex, 1)[0]);
  }

  const orderMap = new Map<string, number>();
  arranged.forEach((g, idx) => orderMap.set(g.id, idx + 1));

  return games.map((g) =>
    orderMap.has(g.id)
      ? { ...g, order: orderMap.get(g.id)!, updatedAt: new Date().toISOString() }
      : g
  );
}

export function detectQuickWins(games: GameItem[]): GameItem[] {
  return games
    .filter((g) => {
      if (g.status === 'completed' || g.status === 'dropped') return false;
      if (g.playtimeMinutes < 60) return false;
      return getProgressPercent(g) >= 65;
    })
    .sort((a, b) => getProgressPercent(b) - getProgressPercent(a));
}

export function detectDustCollectors(games: GameItem[]): GameItem[] {
  return games
    .filter(
      (g) =>
        g.playtimeMinutes === 0 &&
        g.status !== 'completed' &&
        g.status !== 'dropped'
    )
    .sort((a, b) => a.title.localeCompare(b.title));
}

const ROMAN_MAP: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
};

const KNOWN_SEQUEL_SUBTITLES: Record<string, { franchise: string; num: number }> = {
  'metro 2033': { franchise: 'metro', num: 1 },
  'metro last light': { franchise: 'metro', num: 2 },
  'metro exodus': { franchise: 'metro', num: 3 },
  'half life': { franchise: 'half life', num: 1 },
  'half life 2': { franchise: 'half life', num: 2 },
  'batman arkham asylum': { franchise: 'batman arkham', num: 1 },
  'batman arkham city': { franchise: 'batman arkham', num: 2 },
  'batman arkham origins': { franchise: 'batman arkham', num: 3 },
  'batman arkham knight': { franchise: 'batman arkham', num: 4 },
};

function parseFranchisePart(title: string): { franchise: string; part: number } | null {
  const cleaned = title
    .toLowerCase()
    .replace(/[:™®\-–—]/g, ' ')
    .replace(/\b(redux|remastered|definitive edition|goty|complete edition|enhanced edition)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (KNOWN_SEQUEL_SUBTITLES[cleaned]) {
    return {
      franchise: KNOWN_SEQUEL_SUBTITLES[cleaned].franchise,
      part: KNOWN_SEQUEL_SUBTITLES[cleaned].num,
    };
  }

  const arabicMatch = cleaned.match(/^(.+?)\s+(\d{1,2})$/);
  if (arabicMatch) {
    const num = Number(arabicMatch[2]);
    if (num >= 1 && num <= 20) {
      return { franchise: arabicMatch[1].trim(), part: num };
    }
  }

  const romanMatch = cleaned.match(/^(.+?)\s+(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/);
  if (romanMatch) {
    return {
      franchise: romanMatch[1].trim(),
      part: ROMAN_MAP[romanMatch[2]],
    };
  }

  return null;
}

export function checkFranchiseChainViolations(games: GameItem[]): FranchiseViolation[] {
  const active = games
    .filter(isGameInSchedule)
    .sort((a, b) => {
      if (a.status === 'playing' && b.status !== 'playing') return -1;
      if (b.status === 'playing' && a.status !== 'playing') return 1;
      return a.order - b.order;
    });

  const parsed = active.map((game, index) => ({
    game,
    index,
    info: parseFranchisePart(game.title),
  }));

  const violations: FranchiseViolation[] = [];

  for (let i = 0; i < parsed.length; i++) {
    const later = parsed[i];
    if (!later.info) continue;
    for (let j = i + 1; j < parsed.length; j++) {
      const earlier = parsed[j];
      if (!earlier.info) continue;
      if (
        earlier.info.franchise === later.info.franchise &&
        earlier.info.part < later.info.part
      ) {
        violations.push({
          franchiseKey: later.info.franchise,
          earlierGame: earlier.game,
          laterGame: later.game,
          earlierIndex: j + 1,
          laterIndex: i + 1,
        });
      }
    }
  }

  return violations;
}

export function checkPreDownloadAlerts(games: GameItem[]): DiskPreDownloadAdvice | null {
  const playing =
    games.find((g) => g.status === 'playing') ??
    games
      .filter((g) => g.status === 'up_next' && isGameInSchedule(g))
      .sort((a, b) => a.order - b.order)[0];

  if (!playing) return null;
  const progress = getProgressPercent(playing);
  if (progress < 85) return null;

  const nextGame = games
    .filter((g) => g.status === 'up_next' && isGameInSchedule(g) && g.id !== playing.id)
    .sort((a, b) => a.order - b.order)[0];

  const completedInstalledGames = games
    .filter((g) => g.status === 'completed' && g.isInstalled && g.sizeOnDiskBytes > 0)
    .map((game) => ({
      game,
      sizeGb: Number((game.sizeOnDiskBytes / 1024 ** 3).toFixed(1)),
    }));

  const totalReclaimableGb = Number(
    completedInstalledGames.reduce((sum, item) => sum + item.sizeGb, 0).toFixed(1)
  );

  return {
    nearingCompletionGame: playing,
    progressPercent: progress,
    nextGame,
    nextGameSizeGb: nextGame
      ? Number((nextGame.sizeOnDiskBytes / 1024 ** 3).toFixed(1))
      : 0,
    completedInstalledGames,
    totalReclaimableGb,
  };
}
