import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GameItem, PlaySession } from '@khatma/shared';

const execFileAsync = promisify(execFile);

// Longest time one check may add. A bigger gap means the PC was asleep, not that the game was played.
const MAX_GAP_MS = 60_000;

export interface ActiveTrackedGame {
  game: GameItem;
  startedAtMs: number;
  lastSeenMs: number;
  playedMs: number;
}

/** Names of the running programs, or null when Windows did not answer (which is not the same as "none"). */
async function listRunningProcessNames(): Promise<Set<string> | null> {
  if (process.platform !== 'win32') return new Set();
  try {
    const { stdout } = await execFileAsync(
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tasklist.exe'),
      ['/FO', 'CSV', '/NH'],
      { timeout: 10_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }
    );
    const procs = new Set<string>();
    for (const line of stdout.split(/\r?\n/)) {
      const match = line.match(/^"([^"]+)"/);
      if (match?.[1]) procs.add(match[1].toLowerCase());
    }
    return procs.size > 0 ? procs : null;
  } catch {
    return null;
  }
}

export class SessionTracker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private active: ActiveTrackedGame | null = null;
  private lateNightWarned = false;

  constructor(
    private readonly getGames: () => GameItem[],
    private readonly getLateNightGuardMinutes: () => number,
    private readonly onSessionEnded: (session: PlaySession) => void,
    private readonly onLateNightWarning: (game: GameItem, minutesPlayed: number) => void,
    private readonly listProcesses: () => Promise<Set<string> | null> = listRunningProcessNames
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.scheduleNext();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.finishActive();
  }

  private scheduleNext(): void {
    if (!this.running) return;
    // Poll every 30s when idle; tighten to 15s only while a play session is active
    const delayMs = this.active ? 15_000 : 30_000;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick().finally(() => this.scheduleNext());
    }, delayMs);
    this.timer.unref?.();
  }

  getActiveSession(): ActiveTrackedGame | null {
    return this.active;
  }

  private async tick(): Promise<void> {
    const games = this.getGames().filter((g) => g.executableName);
    if (games.length === 0 && !this.active) return;

    const running = await this.listProcesses();
    if (!running || !this.running) return;

    const matched = games.find(
      (g) => g.executableName && running.has(g.executableName.toLowerCase())
    );

    if (matched) {
      const now = Date.now();
      if (!this.active || this.active.game.id !== matched.id) {
        this.finishActive();
        this.active = { game: matched, startedAtMs: now, lastSeenMs: now, playedMs: 0 };
      } else {
        this.active.playedMs += Math.min(MAX_GAP_MS, Math.max(0, now - this.active.lastSeenMs));
        this.active.lastSeenMs = now;
        const elapsedMin = Math.floor(this.active.playedMs / 60000);
        const guardLimit = this.getLateNightGuardMinutes();
        if (!this.lateNightWarned && guardLimit > 0 && elapsedMin >= guardLimit) {
          this.lateNightWarned = true;
          this.onLateNightWarning(this.active.game, elapsedMin);
        }
      }
      return;
    }

    this.finishActive();
  }

  private finishActive(): void {
    const finished = this.active;
    this.active = null;
    this.lateNightWarned = false;
    if (!finished) return;

    const durationMinutes = Math.round(finished.playedMs / 60000);
    if (durationMinutes < 5) return;
    this.onSessionEnded({
      id: `sess-${finished.lastSeenMs}`,
      gameId: finished.game.id,
      appId: finished.game.appId ?? 0,
      title: finished.game.title,
      startedAt: new Date(finished.startedAtMs).toISOString(),
      endedAt: new Date(finished.lastSeenMs).toISOString(),
      durationMinutes: Math.min(1440, durationMinutes),
      source: 'auto',
      completedAfter: false,
    });
  }
}
