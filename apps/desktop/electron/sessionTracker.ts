import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GameItem, PlaySession } from '@khatma/shared';

const execFileAsync = promisify(execFile);

export interface ActiveTrackedGame {
  game: GameItem;
  startedAtMs: number;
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
    private readonly onLateNightWarning: (game: GameItem, minutesPlayed: number) => void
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

  private async listRunningProcessNames(): Promise<Set<string>> {
    if (process.platform !== 'win32') return new Set();
    try {
      const { stdout } = await execFileAsync(
        'tasklist',
        ['/FO', 'CSV', '/NH'],
        { timeout: 3000 }
      );
      const procs = new Set<string>();
      for (const line of stdout.split(/\r?\n/)) {
        const match = line.match(/^"([^"]+)"/);
        if (match?.[1]) procs.add(match[1].toLowerCase());
      }
      return procs;
    } catch {
      return new Set();
    }
  }

  private async tick(): Promise<void> {
    const games = this.getGames().filter((g) => g.executableName);
    if (games.length === 0 && !this.active) return;

    const running = await this.listRunningProcessNames();

    const matched = games.find(
      (g) => g.executableName && running.has(g.executableName.toLowerCase())
    );

    if (matched) {
      if (!this.active || this.active.game.id !== matched.id) {
        this.active = { game: matched, startedAtMs: Date.now() };
        this.lateNightWarned = false;
      } else {
        const elapsedMin = Math.floor((Date.now() - this.active.startedAtMs) / 60000);
        const guardLimit = this.getLateNightGuardMinutes();
        if (!this.lateNightWarned && guardLimit > 0 && elapsedMin >= guardLimit) {
          this.lateNightWarned = true;
          this.onLateNightWarning(this.active.game, elapsedMin);
        }
      }
      return;
    }

    if (this.active) {
      const endedAtMs = Date.now();
      const durationMinutes = Math.max(
        0,
        Math.round((endedAtMs - this.active.startedAtMs) / 60000)
      );
      const finished = this.active;
      this.active = null;
      this.lateNightWarned = false;

      if (durationMinutes >= 5) {
        this.onSessionEnded({
          id: `sess-${endedAtMs}`,
          gameId: finished.game.id,
          appId: finished.game.appId ?? 0,
          title: finished.game.title,
          startedAt: new Date(finished.startedAtMs).toISOString(),
          endedAt: new Date(endedAtMs).toISOString(),
          durationMinutes: Math.min(1440, durationMinutes),
          source: 'auto',
          completedAfter: false,
        });
      }
    }
  }
}
