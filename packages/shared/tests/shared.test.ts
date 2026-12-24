import { describe, expect, it } from 'vitest';
import {
  applyAntiBurnoutOrder,
  applySwipeTriageAction,
  buildPlayHeatmap,
  calculateSchedule,
  checkFranchiseChainViolations,
  checkPreDownloadAlerts,
  computeProfileStats,
  computeTasteMatch,
  computeWishlistGatekeeper,
  createTournament,
  detectDustCollectors,
  detectQuickWins,
  estimateRemainingSessions,
  formatDisplayDate,
  generateScheduleIcs,
  getBackloggdGameUrl,
  getBackloggdProfileUrl,
  getCurrentMatch,
  getRemainingHours,
  getTargetHours,
  isGameInSchedule,
  isNearFinish,
  matchBackloggdToSteam,
  migrateAutoDumpedSchedule,
  parseBackloggdCsv,
  parseBackloggdJson,
  parseBackloggdPublicHtml,
  pickTournamentWinner,
  suggestStarterSchedule,
  type GameItem,
} from '../src/index.js';

function makeGame(overrides: Partial<GameItem> & { id: string; title: string }): GameItem {
  return {
    status: 'up_next',
    order: 1,
    playtimeMinutes: 0,
    estimatedHours: 10,
    completionStyle: 'main',
    genres: ['Action'],
    tags: [],
    coverUrl: '',
    isInstalled: false,
    sizeOnDiskBytes: 0,
    whereLeftOff: '',
    source: 'steam_api',
    updatedAt: '2026-11-28T00:00:00Z',
    ...overrides,
  };
}

describe('@khatma/shared scheduler', () => {
  it('calculates sequential ETA dates subtracting played hours', () => {
    const games: GameItem[] = [
      makeGame({
        id: 'g1',
        title: 'Hollow Knight',
        status: 'playing',
        order: 1,
        playtimeMinutes: 600, // 10h played
        estimatedHours: 20, // 10h left
      }),
      makeGame({
        id: 'g2',
        title: 'Portal 2',
        status: 'up_next',
        order: 2,
        playtimeMinutes: 0,
        estimatedHours: 8,
      }),
    ];
    const schedule = calculateSchedule(
      games,
      { weekdayHours: 2, weekendHours: 2, weekendDays: [5, 6] },
      new Date('2026-12-01T00:00:00Z')
    );
    expect(schedule).toHaveLength(2);
    expect(schedule[0].remainingHours).toBe(10);
    expect(schedule[0].progressPercent).toBe(50);
    expect(schedule[0].projectedEndDate).toBe('2026-12-05');
    expect(schedule[1].remainingHours).toBe(8);
    expect(schedule[1].projectedEndDate).toBe('2026-12-09');
  });

  it('applies anti-burnout ordering to interleave short palette cleansers', () => {
    const games: GameItem[] = [
      makeGame({ id: 'l1', title: 'Elden Ring', order: 1, estimatedHours: 60, genres: ['RPG'] }),
      makeGame({ id: 'l2', title: 'Witcher 3', order: 2, estimatedHours: 55, genres: ['RPG'] }),
      makeGame({ id: 's1', title: 'Inside', order: 3, estimatedHours: 4, genres: ['Puzzle'] }),
    ];
    const reordered = applyAntiBurnoutOrder(games)
      .slice()
      .sort((a, b) => a.order - b.order);
    expect(reordered[0].id).toBe('l1');
    expect(reordered[1].id).toBe('s1');
    expect(reordered[2].id).toBe('l2');
  });

  it('detects quick wins and dust collectors', () => {
    const games: GameItem[] = [
      makeGame({ id: 'q1', title: 'Celeste', playtimeMinutes: 480, estimatedHours: 10 }), // 80%
      makeGame({ id: 'd1', title: 'Dusty', playtimeMinutes: 0, estimatedHours: 12 }),
    ];
    expect(detectQuickWins(games).map((g) => g.id)).toEqual(['q1']);
    expect(detectDustCollectors(games).map((g) => g.id)).toEqual(['d1']);
  });

  it('flags franchise chain lock violations and disk pre-download alerts', () => {
    const games: GameItem[] = [
      makeGame({
        id: 'w3',
        title: 'The Witcher 3',
        status: 'playing',
        order: 1,
        playtimeMinutes: 540, // 9h
        estimatedHours: 10, // 90%
      }),
      makeGame({
        id: 'w2',
        title: 'The Witcher 2',
        status: 'up_next',
        order: 2,
        sizeOnDiskBytes: 20 * 1024 ** 3,
      }),
      makeGame({
        id: 'done',
        title: 'Old Completed',
        status: 'completed',
        isInstalled: true,
        sizeOnDiskBytes: 50 * 1024 ** 3,
      }),
    ];
    const violations = checkFranchiseChainViolations(games);
    expect(violations).toHaveLength(1);
    expect(violations[0].earlierGame.id).toBe('w2');

    const alert = checkPreDownloadAlerts(games);
    expect(alert).not.toBeNull();
    expect(alert?.nextGame?.id).toBe('w2');
    expect(alert?.nextGameSizeGb).toBe(20);
    expect(alert?.totalReclaimableGb).toBe(50);
  });
});

describe('@khatma/shared tournament, gamification, taste, backloggd, ics', () => {
  it('completes a 4-game head-to-head tournament bracket', () => {
    const entrants = [
      makeGame({ id: 'a', title: 'A' }),
      makeGame({ id: 'b', title: 'B' }),
      makeGame({ id: 'c', title: 'C' }),
      makeGame({ id: 'd', title: 'D' }),
    ];
    let state = createTournament(entrants);
    let safety = 0;
    while (!state.winner && safety < 10) {
      const match = getCurrentMatch(state);
      expect(match).not.toBeNull();
      state = pickTournamentWinner(state, match![0].id);
      safety++;
    }
    expect(state.winner?.id).toBe('a');
    expect(state.rankedResult.map((g) => g.id)).toHaveLength(4);
  });

  it('computes XP rank, heatmap, wishlist gatekeeper, and taste match', () => {
    const games = [
      makeGame({
        id: 'g1',
        appId: 100,
        title: 'G1',
        status: 'completed',
        completedAt: '2026-11-27T12:00:00Z',
        playtimeMinutes: 1200,
        rating: 9,
      }),
      makeGame({
        id: 'g2',
        appId: 200,
        title: 'G2',
        status: 'completed',
        completedAt: '2026-11-28T12:00:00Z',
        playtimeMinutes: 600,
      }),
    ];
    const stats = computeProfileStats(games, [], new Date('2026-11-28T18:00:00Z'));
    expect(stats.completedCount).toBe(2);
    expect(stats.xp).toBeGreaterThan(300);
    expect(stats.streakDays).toBe(2);

    const heatmap = buildPlayHeatmap([], games, new Date('2026-11-28T12:00:00Z'));
    expect(heatmap).toHaveLength(364);
    expect(heatmap[heatmap.length - 1].completions).toBe(1);

    const gate = computeWishlistGatekeeper(5, 2, 1);
    expect(gate.earnedPermits).toBe(2);
    expect(gate.availablePermits).toBe(1);
    expect(gate.completionsUntilNextPermit).toBe(1);

    const taste = computeTasteMatch(games, [100, 200, 300], [
      { appId: 100, title: 'G1', completedAt: '2026-11-20' },
    ]);
    expect(taste.sharedAppIds).toEqual([100, 200]);
    expect(taste.tasteMatchPercent).toBeGreaterThan(70);
  });

  it('parses Backloggd CSV/JSON/HTML and matches Steam titles', () => {
    const csv = `Title,Status,Rating,Notes\n"Hollow Knight, Voidheart Edition",Played,4.5,"Masterpiece, loved it"\nHades,Backlog,,`;
    const fromCsv = parseBackloggdCsv(csv);
    expect(fromCsv).toHaveLength(2);
    expect(fromCsv[0].status).toBe('completed');
    expect(fromCsv[0].rating).toBe(9);
    expect(fromCsv[1].status).toBe('up_next');

    const json = JSON.stringify([{ name: 'Hollow Knight', list: 'Playing', rating: 5 }]);
    expect(parseBackloggdJson(json)[0].status).toBe('playing');

    const html = `<div class="game-cover"><img alt="Hollow Knight" src="/x.jpg"></div>`;
    expect(parseBackloggdPublicHtml(html)[0].title).toBe('Hollow Knight');

    const steam = [makeGame({ id: 'hk', appId: 367520, title: 'Hollow Knight' })];
    const match = matchBackloggdToSteam([{ title: 'Hollow Knight: Definitive Edition', status: 'up_next' }], steam);
    expect(match.matched).toHaveLength(1);
    expect(getBackloggdGameUrl("Marvel's Spider-Man")).toBe(
      'https://www.backloggd.com/games/marvels-spider-man/'
    );
    expect(getBackloggdProfileUrl('user_1')).toBe('https://www.backloggd.com/u/user_1/');
  });

  it('generates RFC-5545 .ics calendar', () => {
    const ics = generateScheduleIcs([
      {
        game: makeGame({ id: 'g1', title: 'Hades, II' }),
        rank: 1,
        targetHours: 15,
        playedHours: 3,
        remainingHours: 12,
        nearFinish: false,
        remainingSessions: 6,
        progressPercent: 20,
        projectedStartDate: '2026-12-01',
        projectedEndDate: '2026-12-06',
        daysRequired: 6,
      },
    ]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:#1 Hades\\, II (12h)');
    expect(ics).toContain('END:VCALENDAR');
    expect(formatDisplayDate('2026-12-03', 'ar')).toBe('3 ديسمبر 2026');
    expect(formatDisplayDate('2026-12-03', 'en')).toBe('Dec 3, 2026');
  });

  it('computes HLTB 3-playstyle target/remaining hours, nearFinish, and manual override', () => {
    const base = makeGame({
      id: 'hk',
      title: 'Hollow Knight',
      playtimeMinutes: 1800, // 30h played
      estimatedHours: 27,
      hltbMainHours: 27,
      hltbExtrasHours: 41.5,
      hltbCompletionistHours: 64,
      completionStyle: 'main',
    });

    expect(getTargetHours(base)).toBe(27);
    expect(getRemainingHours(base)).toBe(0);
    expect(isNearFinish(base)).toBe(true);

    const extras = { ...base, completionStyle: 'extras' as const };
    expect(getTargetHours(extras)).toBe(41.5);
    expect(getRemainingHours(extras)).toBe(11.5);
    expect(isNearFinish(extras)).toBe(false);

    const comp = { ...base, completionStyle: 'completionist' as const };
    expect(getTargetHours(comp)).toBe(64);
    expect(getRemainingHours(comp)).toBe(34);

    const manual = { ...comp, manualEstimatedHours: 50 };
    expect(getTargetHours(manual)).toBe(50);
    expect(getRemainingHours(manual)).toBe(20);
  });

  it('schedules with custom 7-day weekly playtime rhythm including 0h rest days', () => {
    // 2026-12-01 is Tuesday (day index 2). Give Wed (3) = 0h rest day, Tue/Thu = 2h, Fri = 4h
    const games = [makeGame({ id: 'r1', title: 'Rhythm Test', status: 'playing', estimatedHours: 6 })];
    const budget = {
      weekdayHours: 2,
      weekendHours: 4,
      weekendDays: [5, 6],
      dailyHours: [0, 0, 2, 0, 2, 4, 0],
    };
    const sched = calculateSchedule(games, budget, new Date('2026-12-01T00:00:00Z'));
    // Tue 2h -> Wed 0h -> Thu 2h -> Fri 2h of 4h => finishes 2026-12-04
    expect(sched[0].projectedEndDate).toBe('2026-12-04');
    expect(estimateRemainingSessions(6, budget)).toBeGreaterThan(0);
  });

  it('applies Swipe Triage transitions for right, up, down, and left', () => {
    const games = [
      makeGame({ id: 'g1', appId: 10, title: 'G1', status: 'up_next', order: 1 }),
      makeGame({ id: 'g2', appId: 20, title: 'G2', status: 'on_hold', order: 2 }),
    ];

    const promoted = applySwipeTriageAction(games, 'g2', 'right');
    expect(promoted.games.find((g) => g.id === 'g2')?.status).toBe('up_next');
    expect(promoted.games.find((g) => g.id === 'g2')?.order).toBe(1);

    const completed = applySwipeTriageAction(games, 'g1', 'up');
    expect(completed.games.find((g) => g.id === 'g1')?.status).toBe('completed');

    const held = applySwipeTriageAction(games, 'g1', 'down');
    expect(held.games.find((g) => g.id === 'g1')?.status).toBe('on_hold');

    const hidden = applySwipeTriageAction(games, 'g2', 'left');
    expect(hidden.games).toHaveLength(1);
    expect(hidden.hiddenAppId).toBe(20);
  });

  it('separates Library (inSchedule: false) from Completion Schedule and migrates auto-dumped queues', () => {
    const games = [
      makeGame({ id: 'sched-1', title: 'Hollow Knight', status: 'playing', inSchedule: true, order: 1 }),
      makeGame({ id: 'sched-2', title: 'Portal 2', status: 'up_next', inSchedule: true, order: 2 }),
      makeGame({ id: 'lib-1', title: 'Unpacking', status: 'up_next', inSchedule: false, order: 3 }),
      makeGame({ id: 'lib-2', title: 'DREDGE', status: 'up_next', inSchedule: false, order: 4 }),
    ];

    expect(isGameInSchedule(games[0])).toBe(true);
    expect(isGameInSchedule(games[1])).toBe(true);
    expect(isGameInSchedule(games[2])).toBe(false);

    const schedule = calculateSchedule(
      games,
      { weekdayHours: 2, weekendHours: 2, weekendDays: [5, 6] },
      new Date('2026-12-01T00:00:00Z')
    );
    expect(schedule.map((s) => s.game.id)).toEqual(['sched-1', 'sched-2']);

    // Bulk migration: > 40 auto-dumped up_next games move to Library while preserving playing/completed
    const bulk: GameItem[] = [
      makeGame({ id: 'keep-playing', title: 'Active Main', status: 'playing', order: 1 }),
      makeGame({ id: 'keep-done', title: 'Done Game', status: 'completed', order: 2 }),
      ...Array.from({ length: 50 }, (_, i) =>
        makeGame({ id: `dump-${i}`, title: `Game ${i}`, status: 'up_next', order: i + 3 })
      ),
    ];
    const migrated = migrateAutoDumpedSchedule(bulk);
    expect(migrated.migrated).toBe(true);
    expect(migrated.games.find((g) => g.id === 'keep-playing')?.inSchedule).toBe(true);
    expect(migrated.games.find((g) => g.id === 'dump-0')?.inSchedule).toBe(false);

    // Starter picker promotes up to 5 varied games from Library into Schedule
    const starterPool: GameItem[] = [
      makeGame({ id: 'p1', title: 'Before Your Eyes', inSchedule: false, isInstalled: true, estimatedHours: 1.7, genres: ['Adventure'] }),
      makeGame({ id: 'p2', title: 'Unpacking', inSchedule: false, isInstalled: true, estimatedHours: 3.6, genres: ['Puzzle'] }),
      makeGame({ id: 'p3', title: 'DREDGE', inSchedule: false, isInstalled: true, estimatedHours: 9.7, genres: ['RPG'] }),
      makeGame({ id: 'p4', title: 'Hades', inSchedule: false, isInstalled: false, estimatedHours: 22.5, genres: ['Roguelike'] }),
      makeGame({ id: 'p5', title: 'Celeste', inSchedule: false, isInstalled: true, estimatedHours: 8, genres: ['Platformer'] }),
      makeGame({ id: 'p6', title: 'Already In', inSchedule: true, status: 'playing', estimatedHours: 20, genres: ['Action'] }),
    ];
    const suggested = suggestStarterSchedule(starterPool, 5);
    const newlyScheduled = suggested.filter((g) => g.id !== 'p6' && isGameInSchedule(g));
    expect(newlyScheduled).toHaveLength(5);
    expect(suggested.find((g) => g.id === 'p6')?.status).toBe('playing');
  });
});
