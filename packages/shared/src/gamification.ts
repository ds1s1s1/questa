import { localDateKey } from './scheduler.js';
import type { GameItem, PlaySession, ProfileStats } from './types.js';

export interface RankTier {
  minXp: number;
  titleAr: string;
  titleEn: string;
  badgeColor: string;
}

export const RANK_TIERS: RankTier[] = [
  { minXp: 0, titleAr: 'مبتدئ الباك لوق', titleEn: 'Backlog Rookie', badgeColor: '#94a3b8' },
  { minXp: 300, titleAr: 'مغامر صاعد', titleEn: 'Quest Seeker', badgeColor: '#38bdf8' },
  { minXp: 900, titleAr: 'صياد التختيمات', titleEn: 'Completion Hunter', badgeColor: '#22d3ee' },
  { minXp: 2000, titleAr: 'فارس المكتبة', titleEn: 'Library Knight', badgeColor: '#a855f7' },
  { minXp: 4000, titleAr: 'أسطورة التختيم', titleEn: 'Khatma Legend', badgeColor: '#f59e0b' },
];

export function computeProfileStats(
  games: GameItem[],
  sessions: PlaySession[],
  now: Date = new Date()
): ProfileStats {
  const completed = games.filter((g) => g.status === 'completed');
  // Tracked sessions are already part of playtimeMinutes
  const totalMinutes = games.reduce((sum, g) => sum + Math.max(0, g.playtimeMinutes || 0), 0);

  const totalHoursLogged = Math.round(totalMinutes / 60);
  const xp = completed.length * 150 + Math.min(2000, totalHoursLogged * 5);

  let tier = RANK_TIERS[0];
  for (const candidate of RANK_TIERS) {
    if (xp >= candidate.minXp) tier = candidate;
  }

  const streakDays = computeActivityStreakDays(sessions, completed, now);

  return {
    completedCount: completed.length,
    totalHoursLogged,
    xp,
    rankTitleAr: tier.titleAr,
    rankTitleEn: tier.titleEn,
    streakDays,
  };
}

function computeActivityStreakDays(
  sessions: PlaySession[],
  completed: GameItem[],
  now: Date
): number {
  const days = new Set<string>();
  for (const s of sessions) {
    if (s.endedAt) days.add(localDateKey(s.endedAt));
  }
  for (const g of completed) {
    if (g.completedAt) days.add(localDateKey(g.completedAt));
  }
  // A day without play ends the streak, but today still counts as open
  const yesterday = localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const sorted = Array.from(days).sort().reverse();
  if (sorted.length === 0 || sorted[0] < yesterday) return 0;

  let streak = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1] + 'T00:00:00Z');
    const curr = new Date(sorted[i] + 'T00:00:00Z');
    const diffDays = Math.round((prev.getTime() - curr.getTime()) / 86400000);
    if (diffDays === 1) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export interface HeatmapDay {
  date: string;
  minutes: number;
  completions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

/**
 * Builds a 52-week (364-day) GitHub-style play heatmap ending at `endDate`.
 */
export function buildPlayHeatmap(
  sessions: PlaySession[],
  games: GameItem[],
  endDate: Date = new Date()
): HeatmapDay[] {
  const dayMinutes = new Map<string, number>();
  const dayCompletions = new Map<string, number>();

  for (const s of sessions) {
    const key = localDateKey(s.endedAt || s.startedAt || '');
    dayMinutes.set(key, (dayMinutes.get(key) ?? 0) + Math.max(0, s.durationMinutes || 0));
  }

  for (const g of games) {
    if (g.status === 'completed' && g.completedAt) {
      const key = localDateKey(g.completedAt);
      dayCompletions.set(key, (dayCompletions.get(key) ?? 0) + 1);
      if (!dayMinutes.has(key)) dayMinutes.set(key, 60);
    }
  }

  const days: HeatmapDay[] = [];
  const totalDays = 364;
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(
      Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - i)
    );
    const iso = d.toISOString().slice(0, 10);
    const minutes = dayMinutes.get(iso) ?? 0;
    const completions = dayCompletions.get(iso) ?? 0;

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (completions > 0 || minutes >= 180) level = 4;
    else if (minutes >= 90) level = 3;
    else if (minutes >= 45) level = 2;
    else if (minutes > 0) level = 1;

    days.push({ date: iso, minutes, completions, level });
  }

  return days;
}

export interface GatekeeperStatus {
  completedCount: number;
  ratio: number;
  earnedPermits: number;
  usedPermits: number;
  availablePermits: number;
  completionsUntilNextPermit: number;
}

/**
 * Wishlist Gatekeeper (#17): earn 1 purchase permit for every `ratio` completed games.
 */
export function computeWishlistGatekeeper(
  completedCount: number,
  ratio: number,
  usedPermits: number
): GatekeeperStatus {
  const safeRatio = Math.max(1, Math.round(ratio || 2));
  const earnedPermits = Math.floor(Math.max(0, completedCount) / safeRatio);
  const safeUsed = Math.max(0, Math.min(earnedPermits, usedPermits));
  const availablePermits = Math.max(0, earnedPermits - safeUsed);
  const remainder = Math.max(0, completedCount) % safeRatio;
  const completionsUntilNextPermit = safeRatio - remainder;

  return {
    completedCount,
    ratio: safeRatio,
    earnedPermits,
    usedPermits: safeUsed,
    availablePermits,
    completionsUntilNextPermit,
  };
}
