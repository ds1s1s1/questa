import { describe, expect, it } from 'vitest';
import type { GameItem, UserProfile } from '@khatma/shared';
import {
  CLOUD_GAME_LIMIT,
  gamesForCloud,
  mergeRemoteGames,
  mergeRemoteProfile,
  webUrl,
} from '../src/lib/cloudMerge.js';

const game = (id: string, patch: Partial<GameItem> = {}): GameItem => ({
  id,
  title: id,
  status: 'up_next',
  order: 1,
  playtimeMinutes: 100,
  estimatedHours: 10,
  completionStyle: 'main',
  genres: [],
  tags: [],
  isInstalled: false,
  sizeOnDiskBytes: 0,
  whereLeftOff: '',
  source: 'steam_api',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch,
});
const LATER = '2026-02-01T00:00:00.000Z';

describe('what is sent to the cloud', () => {
  it('leaves library-only games on the PC and puts the schedule before the limit', () => {
    const library = Array.from({ length: 5000 }, (_, i) => game(`lib${i}`, { inSchedule: false }));
    const done = Array.from({ length: 400 }, (_, i) =>
      game(`done${i}`, { status: 'completed', completedAt: new Date(Date.UTC(2025, 0, 1 + i)).toISOString() })
    );
    const sent = gamesForCloud([...library, ...done, game('next', { order: 9 }), game('now', { status: 'playing' })]);
    expect(sent).toHaveLength(CLOUD_GAME_LIMIT);
    expect(sent.slice(0, 3).map((g) => g.id)).toEqual(['now', 'next', 'done399']);
    expect(sent.some((g) => g.id.startsWith('lib'))).toBe(false);
  });

  it('sends web links only, never a cut picture or a local path', () => {
    expect(webUrl('https://a.example/x.jpg')).toBe('https://a.example/x.jpg');
    for (const bad of [undefined, '', 'data:image/png;base64,AAAA', 'questa-media://profile?f=a', 'javascript:alert(1)', `https://a/${'x'.repeat(600)}`])
      expect(webUrl(bad)).toBe('');
  });
});

describe('what comes back from the cloud', () => {
  it('takes a newer change without erasing values the cloud does not have', () => {
    const local = [game('a', { coverUrl: 'c', rating: 8, playtimeMinutes: 500, whereLeftOff: 'boss' }), game('b')];
    const next = mergeRemoteGames(local, [
      { id: 'a', status: 'completed', coverUrl: '', rating: undefined, playtimeMinutes: 100, whereLeftOff: '', updatedAt: LATER },
      { id: 'unknown', title: 'x', updatedAt: LATER },
    ]);
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ status: 'completed', completedAt: LATER, coverUrl: 'c', rating: 8, playtimeMinutes: 500, whereLeftOff: 'boss' });
    expect(next[1]).toBe(local[1]);
  });

  it('ignores older or equal data and reports that nothing changed', () => {
    const local = [game('a')];
    expect(mergeRemoteGames(local, [{ id: 'a', title: 'old', updatedAt: local[0].updatedAt }])).toBe(local);
  });

  it('does not copy a memory note into "where did you stop"', () => {
    const local = [game('a', { status: 'completed', memoryNote: 'great', whereLeftOff: '' })];
    expect(mergeRemoteGames(local, [{ id: 'a', whereLeftOff: 'great', updatedAt: LATER }])[0].whereLeftOff).toBe('');
  });

  it('keeps a local avatar when the cloud copy is empty or older', () => {
    const mine = { displayName: 'Me', avatarUrl: 'data:image/png;base64,AA', updatedAt: '2026-01-01T00:00:00.000Z' } as UserProfile;
    expect(mergeRemoteProfile(mine, { displayName: 'New', avatarUrl: '', updatedAt: LATER })).toMatchObject({ displayName: 'New', avatarUrl: mine.avatarUrl });
    expect(mergeRemoteProfile(mine, { displayName: 'Old', updatedAt: '2025-01-01T00:00:00.000Z' })).toBe(mine);
  });
});
