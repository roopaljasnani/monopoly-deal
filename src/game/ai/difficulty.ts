import type { Difficulty } from "../types/game.types";

/** Tunable weights per difficulty. Randomness is injected from the caller, never from Math.random here. */
export interface AIProfile {
  /** Random jitter added to every move score (bigger = more erratic). */
  noise: number;
  /** How much damaging an opponent's position is worth, relative to improving our own. */
  opponentDamageWeight: number;
  /** Extra weight when the opponent is close to winning. */
  blockLeaderBonus: number;
  /** Multiplier on how much we value keeping cards for later (JSN, Deal Breaker...). */
  holdValue: number;
  /** Probability-ish factor that a targeted action is cancelled by Just Say No. */
  expectedSuccess: number;
  /** Stake (in M) above which we spend a Just Say No on a threat. */
  jsnThreshold: number;
  /** Chance an "easy" bot spends an action card instead of banking it. */
  actionUsePenalty: number;
}

export const AI_PROFILES: Record<Difficulty, AIProfile> = {
  easy: {
    noise: 6,
    opponentDamageWeight: 0.1,
    blockLeaderBonus: 0,
    holdValue: 0.3,
    expectedSuccess: 0.7,
    jsnThreshold: 3,
    actionUsePenalty: 0.65,
  },
  medium: {
    noise: 1.4,
    opponentDamageWeight: 0.35,
    blockLeaderBonus: 0.5,
    holdValue: 0.8,
    expectedSuccess: 0.85,
    jsnThreshold: 4,
    actionUsePenalty: 0,
  },
  hard: {
    noise: 0.3,
    opponentDamageWeight: 0.6,
    blockLeaderBonus: 1.5,
    holdValue: 1,
    expectedSuccess: 0.85,
    jsnThreshold: 3.5,
    actionUsePenalty: 0,
  },
};
