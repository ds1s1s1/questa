import { afterEach, describe, expect, it } from 'vitest';
import {
  applyAntiBurnoutOrder,
  applySwipeTriageAction,
  applyScheduleOrder,
  applyVisibleOrder,
  buildPlayHeatmap,
  calculateSchedule,
  checkFranchiseChainViolations,
  checkPreDownloadAlerts,
  computeProfileStats,
  DEFAULT_BUDGET,
  formatDisplayDate,
  generateScheduleIcs,
  getDailyHours,
  getTargetHours,
  isGameInSchedule,
  localDateKey,
  mapBackloggdStatus,
  parseBackloggdJson,
  type GameItem,
  type GameStatus,
  type PlaySession,
  type WeeklyScheduleBudget,
} from '../src/index.js';

function makeGame(id: string, patch: Partial<GameItem> = {}): GameItem {
  return {
    id,
    appId: 1,
    title: id,
    status: 'up_next',
    inSchedule: true,
    order: 1,
    playtimeMinutes: 0,
    estimatedHours: 10,
    completionStyle: 'main',
    genres: [],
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

/** Small seeded generator, so a failing case is the same on every run. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

const dayNumber = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);

describe('schedule rules hold for any library and budget', () => {
  const statuses: GameStatus[] = ['playing', 'side', 'up_next', 'on_hold', 'completed', 'dropped'];
  const oddHours = [0, 0.1, 5, 14, 63.7, 400, Number.NaN, undefined as unknown as number, -3, Infinity];
  const zones = ['UTC', 'Asia/Riyadh', 'America/New_York', 'Asia/Beirut', 'Pacific/Apia', 'America/Asuncion'];

  it('keeps dates, hours and order valid in 300 random schedules and six time zones', () => {
    const rnd = seeded(7);
    const pick = <T,>(list: T[]): T => list[Math.floor(rnd() * list.length)];
    for (let run = 0; run < 300; run++) {
      process.env.TZ = zones[run % zones.length];
      const budget: WeeklyScheduleBudget = {
        ...DEFAULT_BUDGET,
        dailyHours: Array.from({ length: 7 }, () => pick([0, 0, 0.5, 2, 4.5, 24])),
      };
      const games = Array.from({ length: 1 + Math.floor(rnd() * 25) }, (_, i) =>
        makeGame(`g${i}`, {
          status: pick(statuses),
          inSchedule: pick([true, true, false, undefined]),
          order: Math.floor(rnd() * 30),
          estimatedHours: pick(oddHours),
          hltbMainHours: pick([undefined, ...oddHours]),
          playtimeMinutes: pick([0, 30, 600, 100_000, Number.NaN]),
        })
      );
      const start = new Date(2026, Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28), 23, 30);
      const entries = calculateSchedule(games, budget, start);

      expect(entries.map((e) => e.rank)).toEqual(entries.map((_, i) => i + 1));
      expect(entries).toHaveLength(games.filter(isGameInSchedule).length);
      let previousEnd = localDateKey(start);
      for (const e of entries) {
        for (const n of [e.targetHours, e.playedHours, e.remainingHours, e.progressPercent, e.daysRequired]) {
          expect(Number.isFinite(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(0);
        }
        expect(e.projectedStartDate).toMatch(/^\d{4,}-\d{2}-\d{2}$/);
        expect(e.projectedStartDate >= previousEnd).toBe(true);
        expect(e.projectedEndDate >= e.projectedStartDate).toBe(true);
        if (e.remainingHours > 0) {
          const [y, m, d] = e.projectedStartDate.split('-').map(Number);
          expect(getDailyHours(new Date(y, m - 1, d).getDay(), budget)).toBeGreaterThan(0);
          expect(e.daysRequired).toBe(dayNumber(e.projectedEndDate) - dayNumber(e.projectedStartDate) + 1);
        }
        previousEnd = e.projectedEndDate;
      }
    }
  });

  it('starts the next game on the next free day, not on a day that is already full', () => {
    const budget = { ...DEFAULT_BUDGET, dailyHours: [2, 2, 2, 2, 2, 2, 2] };
    const monday = new Date(2026, 10, 30);
    const [a, b] = calculateSchedule(
      [makeGame('a', { estimatedHours: 2 }), makeGame('b', { order: 2, estimatedHours: 2 })],
      budget,
      monday
    );
    expect([a.projectedStartDate, a.projectedEndDate, a.daysRequired]).toEqual(['2026-11-30', '2026-11-30', 1]);
    expect([b.projectedStartDate, b.projectedEndDate, b.daysRequired]).toEqual(['2026-12-01', '2026-12-01', 1]);
  });

  it('does not schedule play on a rest day', () => {
    const weekendOnly = { ...DEFAULT_BUDGET, dailyHours: [0, 0, 0, 0, 0, 3, 3] };
    const [entry] = calculateSchedule([makeGame('a', { estimatedHours: 6 })], weekendOnly, new Date(2026, 10, 30));
    expect([entry.projectedStartDate, entry.projectedEndDate]).toEqual(['2026-12-04', '2026-12-05']);
  });

  it('uses the estimate when HowLongToBeat has no main story time', () => {
    expect(getTargetHours(makeGame('a', { hltbMainHours: 0, estimatedHours: 30 }))).toBe(30);
    expect(getTargetHours(makeGame('a', { hltbMainHours: 0, estimatedHours: 0 }))).toBe(12);
  });

  it('survives a budget saved by an older version', () => {
    const old = { weekdayHours: 1, weekendHours: 2 } as WeeklyScheduleBudget;
    expect(() => calculateSchedule([makeGame('a')], old)).not.toThrow();
  });

  it('adds a swiped library game to the schedule', () => {
    const { games } = applySwipeTriageAction([makeGame('a', { inSchedule: false })], 'a', 'right');
    expect(isGameInSchedule(games[0])).toBe(true);
  });

  it('only reorders and warns about games that are in the schedule', () => {
    const library = Array.from({ length: 5000 }, (_, i) =>
      makeGame(`Saga ${20 - (i % 20)}`, { id: `lib${i}`, inSchedule: false, order: i + 1 })
    );
    const scheduled = [
      makeGame('long', { order: 9001, estimatedHours: 80, genres: ['RPG'] }),
      makeGame('long2', { order: 9002, estimatedHours: 90, genres: ['RPG'] }),
      makeGame('short', { order: 9003, estimatedHours: 3, genres: ['Puzzle'] }),
    ];
    const started = performance.now();
    const all = [...library, ...scheduled];
    const arranged = applyAntiBurnoutOrder(all);
    expect(arranged.filter((g) => g.inSchedule).sort((a, b) => a.order - b.order).map((g) => g.id)).toEqual([
      'long',
      'short',
      'long2',
    ]);
    expect(arranged.filter((g) => !g.inSchedule).map((g) => g.order)).toEqual(library.map((g) => g.order));
    expect(checkFranchiseChainViolations(all)).toEqual([]);
    expect(checkPreDownloadAlerts([makeGame('now', { status: 'playing', playtimeMinutes: 590 }), ...library])?.nextGame).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('dates follow the calendar of the player', () => {
  it('turns a UTC time stamp into the local day and leaves plain dates alone', () => {
    process.env.TZ = 'Asia/Riyadh'; // UTC+3
    expect(localDateKey('2026-12-01T22:30:00.000Z')).toBe('2026-12-02');
    expect(localDateKey('2026-12-01')).toBe('2026-12-01');
    expect(formatDisplayDate('2026-12-01T22:30:00.000Z', 'en')).toBe('Dec 2, 2026');
    process.env.TZ = 'America/New_York';
    expect(localDateKey('2026-12-02T02:00:00.000Z')).toBe('2026-12-01');
    expect(localDateKey('nonsense')).toBe('nonsense');
  });

  it('puts a late evening session on the right heatmap day', () => {
    process.env.TZ = 'America/New_York';
    const session = { endedAt: '2026-12-02T02:00:00.000Z', durationMinutes: 50 } as PlaySession;
    const days = buildPlayHeatmap([session], [], new Date(2026, 11, 1, 22));
    expect(days.at(-1)).toMatchObject({ date: '2026-12-01', minutes: 50 });
  });

  it('counts a streak only while it is alive', () => {
    const at = (day: number) =>
      ({ endedAt: new Date(2026, 11, day, 20).toISOString(), durationMinutes: 30, source: 'manual' }) as PlaySession;
    const sessions = [at(1), at(2), at(3)];
    expect(computeProfileStats([], sessions, new Date(2026, 11, 3, 23)).streakDays).toBe(3);
    expect(computeProfileStats([], sessions, new Date(2026, 11, 4, 9)).streakDays).toBe(3);
    expect(computeProfileStats([], sessions, new Date(2026, 11, 5, 9)).streakDays).toBe(0);
  });

  it('does not count tracked sessions twice and ignores broken play times', () => {
    // the tracker already added these 120 minutes to the play time of the game
    const session = { endedAt: '2026-12-01T20:00:00Z', durationMinutes: 120, source: 'auto' } as PlaySession;
    const stats = computeProfileStats(
      [makeGame('a', { playtimeMinutes: 120 }), makeGame('b', { playtimeMinutes: Number.NaN })],
      [session]
    );
    expect(stats.totalHoursLogged).toBe(2);
    expect(stats.xp).toBe(10);
  });
});

describe('calendar export', () => {
  const entries = () =>
    calculateSchedule(
      [makeGame('a', { title: 'A, B; C\nD', estimatedHours: 1 }), makeGame('b', { order: 2, estimatedHours: 1 })],
      DEFAULT_BUDGET,
      new Date(2026, 11, 31)
    );

  it('ends an all-day event on the day after the last play day', () => {
    const ics = generateScheduleIcs(entries());
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
    expect(ics).toContain('A\\, B\\; C\\nD');
  });

  it('keeps the same event ids after the order changes, so importing again updates the events', () => {
    const uids = (ics: string) => ics.match(/^UID:.*$/gm)!.sort();
    const swapped = [...entries()].reverse().map((e, i) => ({ ...e, rank: i + 1 }));
    expect(uids(generateScheduleIcs(swapped))).toEqual(uids(generateScheduleIcs(entries())));
  });
});

describe('Backloggd import', () => {
  it('does not mark planned games as being played', () => {
    expect(mapBackloggdStatus('Want to Play')).toBe('up_next');
    expect(mapBackloggdStatus('Currently Playing')).toBe('playing');
    expect(mapBackloggdStatus('Played')).toBe('completed');
  });

  it('reads a JSON file saved with a byte order mark', () => {
    expect(parseBackloggdJson('\uFEFF[{"title":"Hades"}]')).toHaveLength(1);
  });
});

describe('reordering a filtered list', () => {
  const games = ['a', 'b', 'c', 'd', 'e'].map((id, i) => makeGame(id, { order: i + 1 }));
  const ids = (list: GameItem[]) => list.map((g) => g.id).join('');

  it('swaps the shown games among their own places and leaves hidden games where they are', () => {
    const next = applyVisibleOrder(games, [games[3], games[1]], '2030-01-01');
    expect(ids(next)).toBe('adcbe');
    expect(next.map((g) => g.order)).toEqual([1, 2, 3, 4, 5]);
    expect(next.filter((g) => g.updatedAt === '2030-01-01').map((g) => g.id)).toEqual(['d', 'b']);
  });

  it('moves everything when the whole list is shown', () => {
    expect(ids(applyVisibleOrder(games, [...games].reverse()))).toBe('edcba');
  });
});

describe('dragging on the website', () => {
  const games = [
    makeGame('now', { status: 'playing', order: 1 }),
    makeGame('side', { status: 'side', order: 2 }),
    makeGame('next', { order: 3 }),
    makeGame('hold', { status: 'on_hold', order: 4 }),
    makeGame('lib', { inSchedule: false, order: 5 }),
  ];
  const byId = (list: GameItem[]) => Object.fromEntries(list.map((g) => [g.id, g]));

  it('keeps every game, also those that are not on the schedule', () => {
    const next = byId(applyScheduleOrder(games, [games[2], games[0], games[1]]));
    expect(Object.keys(next).sort()).toEqual(['hold', 'lib', 'next', 'now', 'side']);
    expect([next.next.status, next.now.status, next.side.status]).toEqual(['playing', 'up_next', 'up_next']);
    expect(next.hold).toBe(games[3]);
    expect(next.lib).toBe(games[4]);
  });

  it('leaves the side game alone when it did not move', () => {
    const next = byId(applyScheduleOrder(games, [games[0], games[1], games[2]]));
    expect(next.side).toBe(games[1]);
  });
});
