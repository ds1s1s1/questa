import type { GameItem } from './types.js';

export interface TournamentState {
  entrants: GameItem[];
  currentRound: GameItem[];
  nextRound: GameItem[];
  eliminatedInOrder: GameItem[];
  pairIndex: number;
  winner: GameItem | null;
  rankedResult: GameItem[];
}

export function createTournament(games: GameItem[]): TournamentState {
  const entrants = games.slice(0, 16);
  if (entrants.length <= 1) {
    return {
      entrants,
      currentRound: entrants,
      nextRound: [],
      eliminatedInOrder: [],
      pairIndex: 0,
      winner: entrants[0] ?? null,
      rankedResult: entrants,
    };
  }

  return {
    entrants,
    currentRound: entrants,
    nextRound: [],
    eliminatedInOrder: [],
    pairIndex: 0,
    winner: null,
    rankedResult: [],
  };
}

export function getCurrentMatch(
  state: TournamentState
): [GameItem, GameItem] | null {
  if (state.winner) return null;
  const a = state.currentRound[state.pairIndex * 2];
  const b = state.currentRound[state.pairIndex * 2 + 1];
  if (!a || !b) return null;
  return [a, b];
}

export function pickTournamentWinner(
  state: TournamentState,
  winnerId: string
): TournamentState {
  const match = getCurrentMatch(state);
  if (!match) return state;

  const [a, b] = match;
  const chosen = a.id === winnerId ? a : b;
  const loser = a.id === winnerId ? b : a;

  const nextRound = [...state.nextRound, chosen];
  const eliminatedInOrder = [...state.eliminatedInOrder, loser];
  let nextPairIndex = state.pairIndex + 1;

  // Carry bye if odd number of games in current round
  const pairCount = Math.floor(state.currentRound.length / 2);
  if (nextPairIndex >= pairCount) {
    if (state.currentRound.length % 2 === 1) {
      nextRound.push(state.currentRound[state.currentRound.length - 1]);
    }
    if (nextRound.length === 1) {
      const champion = nextRound[0];
      const rankedResult = [champion, ...eliminatedInOrder.slice().reverse()];
      return {
        ...state,
        currentRound: nextRound,
        nextRound: [],
        eliminatedInOrder,
        pairIndex: 0,
        winner: champion,
        rankedResult,
      };
    }
    return {
      ...state,
      currentRound: nextRound,
      nextRound: [],
      eliminatedInOrder,
      pairIndex: 0,
    };
  }

  return {
    ...state,
    nextRound,
    eliminatedInOrder,
    pairIndex: nextPairIndex,
  };
}
