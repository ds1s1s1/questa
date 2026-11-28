import type { FriendCompletion, GameItem } from './types.js';

export interface TasteMatchResult {
  tasteMatchPercent: number;
  sharedAppIds: number[];
}

/**
 * Computes Taste Match % between the user's owned/completed library
 * and a Steam friend's library + recent completions.
 */
export function computeTasteMatch(
  myGames: GameItem[],
  friendLibraryAppIds: number[],
  friendCompletions: FriendCompletion[] = []
): TasteMatchResult {
  const myAppIds = new Set<number>();
  const myLovedAppIds = new Set<number>();

  for (const g of myGames) {
    if (g.appId) {
      myAppIds.add(g.appId);
      if (g.status === 'completed' || (g.rating ?? 0) >= 8) {
        myLovedAppIds.add(g.appId);
      }
    }
  }

  if (myAppIds.size === 0 || friendLibraryAppIds.length === 0) {
    return { tasteMatchPercent: 0, sharedAppIds: [] };
  }

  const friendSet = new Set(friendLibraryAppIds);
  const sharedAppIds: number[] = [];
  for (const appId of myAppIds) {
    if (friendSet.has(appId)) sharedAppIds.push(appId);
  }

  const unionSize = new Set([...myAppIds, ...friendSet]).size;
  const jaccard = unionSize > 0 ? sharedAppIds.length / unionSize : 0;

  let completionBonus = 0;
  for (const fc of friendCompletions) {
    if (fc.appId && myLovedAppIds.has(fc.appId)) {
      completionBonus += 8;
    }
  }

  // Scale Jaccard cleanly so realistic overlapping Steam libraries hit 45%-98%
  const baseScore = Math.min(82, Math.round(Math.sqrt(jaccard) * 100));
  const tasteMatchPercent = Math.min(99, baseScore + Math.min(17, completionBonus));

  return {
    tasteMatchPercent,
    sharedAppIds: sharedAppIds.sort((a, b) => a - b),
  };
}
