import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameItem, PlaySession } from '@khatma/shared';
import { SessionTracker } from '../electron/sessionTracker.js';

const game = (id: string, exe: string): GameItem =>
  ({ id, appId: 1, title: id, status: 'playing', order: 1, executableName: exe }) as GameItem;

describe('automatic play session tracking', () => {
  let running: Set<string> | null;
  let ended: PlaySession[];
  let warned: number[];
  let tracker: SessionTracker;

  const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-01T20:00:00Z') });
    running = new Set();
    ended = [];
    warned = [];
    tracker = new SessionTracker(
      () => [game('a', 'A.exe'), game('b', 'B.exe')],
      () => 120,
      (s) => ended.push(s),
      (_g, m) => warned.push(m),
      async () => running
    );
    tracker.start();
  });
  afterEach(() => {
    tracker.stop();
    vi.useRealTimers();
  });

  it('records one session with the played minutes', async () => {
    running = new Set(['a.exe']);
    await minutes(30);
    running = new Set();
    await minutes(1);
    expect(ended).toHaveLength(1);
    expect(ended[0].gameId).toBe('a');
    expect(ended[0].durationMinutes).toBeGreaterThanOrEqual(29);
    expect(ended[0].durationMinutes).toBeLessThanOrEqual(30);
  });

  it('does not end the session when the process list cannot be read once', async () => {
    running = new Set(['a.exe']);
    await minutes(20);
    running = null;
    await minutes(0.5);
    running = new Set(['a.exe']);
    await minutes(20);
    running = new Set();
    await minutes(1);
    expect(ended).toHaveLength(1);
    expect(ended[0].durationMinutes).toBeGreaterThanOrEqual(39);
  });

  it('keeps the first session when the player switches straight to another game', async () => {
    running = new Set(['a.exe']);
    await minutes(20);
    running = new Set(['b.exe']);
    await minutes(15);
    running = new Set();
    await minutes(1);
    expect(ended.map((s) => s.gameId)).toEqual(['a', 'b']);
    expect(ended[1].durationMinutes).toBeGreaterThanOrEqual(14);
  });

  it('saves the running session when the app quits', async () => {
    running = new Set(['a.exe']);
    await minutes(25);
    tracker.stop();
    expect(ended).toHaveLength(1);
    expect(ended[0].durationMinutes).toBeGreaterThanOrEqual(24);
    tracker.stop();
    expect(ended).toHaveLength(1);
  });

  it('does not count hours the PC spent asleep as play time', async () => {
    running = new Set(['a.exe']);
    await minutes(30);
    vi.setSystemTime(Date.now() + 8 * 3600_000); // lid closed for the night
    await minutes(10);
    running = new Set();
    await minutes(1);
    expect(ended).toHaveLength(1);
    expect(ended[0].durationMinutes).toBeLessThan(45);
    expect(warned).toEqual([]);
  });

  it('ignores launches shorter than five minutes and warns once about a long one', async () => {
    running = new Set(['a.exe']);
    await minutes(3);
    running = new Set();
    await minutes(1);
    expect(ended).toEqual([]);
    running = new Set(['a.exe']);
    await minutes(200);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toBe(120);
  });
});
