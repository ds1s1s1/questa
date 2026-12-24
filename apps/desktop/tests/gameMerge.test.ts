import { describe, expect, it } from 'vitest';
import type { GameItem } from '@khatma/shared';
import { mergeGames, pickNowPlaying, type MergeOptions } from '../electron/gameMerge.js';

const game = (n: number, patch: Partial<GameItem> = {}): GameItem =>
  ({
    id: `steam-${n}`,
    appId: n,
    title: `Game ${n}`,
    status: 'up_next',
    inSchedule: false,
    order: n,
    playtimeMinutes: 0,
    estimatedHours: 10,
    genres: ['Steam'],
    tags: [],
    isInstalled: false,
    sizeOnDiskBytes: 0,
    whereLeftOff: '',
    ...patch,
  }) as GameItem;

const options = (patch: Partial<MergeOptions> = {}): MergeOptions => ({
  source: 'api',
  hiddenAppIds: new Set(),
  excludeDemos: true,
  getStoreDetails: () => null,
  ...patch,
});

const byId = (games: GameItem[]) => new Map(games.map((g) => [g.id, g]));

describe('merging a Steam scan into the library', () => {
  it('keeps notes, status and the longer play time of a known game', () => {
    const current = [game(1, { status: 'playing', whereLeftOff: 'قبل الزعيم', playtimeMinutes: 300, rating: 8 })];
    const [merged] = mergeGames(current, [game(1, { playtimeMinutes: 200 })], options());
    expect(merged).toMatchObject({ status: 'playing', whereLeftOff: 'قبل الزعيم', playtimeMinutes: 300, rating: 8 });
  });

  it('marks a game as not installed once it is gone from disk', () => {
    const current = [game(1, { isInstalled: true, sizeOnDiskBytes: 5 }), game(2, { isInstalled: true, sizeOnDiskBytes: 5 })];
    const merged = byId(mergeGames(current, [game(2, { sizeOnDiskBytes: 9 })], options({ source: 'local' })));
    expect(merged.get('steam-1')).toMatchObject({ isInstalled: false, sizeOnDiskBytes: 0 });
    expect(merged.get('steam-2')).toMatchObject({ isInstalled: true, sizeOnDiskBytes: 9 });
  });

  it('does not touch the installed state on an API sync or an empty scan', () => {
    const current = [game(1, { isInstalled: true })];
    expect(mergeGames(current, [game(2)], options())[0].isInstalled).toBe(true);
    expect(mergeGames(current, [], options({ source: 'local' }))[0].isInstalled).toBe(true);
  });

  it('keeps a completed or annotated game after it is hidden in Steam', () => {
    const current = [
      game(1, { status: 'completed', rating: 9 }),
      game(2, { whereLeftOff: 'chapter 3' }),
      game(3),
    ];
    const merged = mergeGames(current, [], options({ hiddenAppIds: new Set([1, 2, 3]) }));
    expect(merged.map((g) => g.id)).toEqual(['steam-1', 'steam-2']);
  });

  it('adds new games to the library only, after the existing ones', () => {
    const merged = mergeGames([game(1, { order: 41 })], [game(2), game(3, { title: 'Proton 9.0' })], options());
    expect(merged.map((g) => [g.id, g.order, g.inSchedule])).toEqual([
      ['steam-1', 41, false],
      ['steam-2', 42, false],
    ]);
  });

  it('names the next scheduled game, never a random library game', () => {
    expect(pickNowPlaying([game(1), game(2, { inSchedule: true })])?.id).toBe('steam-2');
    expect(pickNowPlaying([game(1)])).toBeUndefined();
    expect(pickNowPlaying([game(2, { inSchedule: true }), game(9, { status: 'playing' })])?.id).toBe('steam-9');
  });
});
