import type { Card } from "../types/card.types";
import type { Command } from "../types/command.types";
import type { GameState, Player } from "../types/game.types";
import { applyCommand } from "../engine/gameReducer";
import { calculateRent } from "../engine/rentCalculator";
import { isSetComplete } from "../engine/properties";
import { AI_PROFILES, type AIProfile } from "./difficulty";
import { assetTotal, propertyScore, threatLevel } from "./positionValue";

const WIN_SCORE = 100000;

/** What a card is worth to keep in hand rather than bank, in M. Used to decide play-vs-bank. */
export function holdUtility(state: GameState, me: Player, card: Card, profile: AIProfile): number {
  const anyOpponentComplete = state.players.some(
    (p) => p.id !== me.id && p.properties.some((s) => isSetComplete(s, state.rules)),
  );
  let u = 0;
  switch (card.actionType) {
    case "just-say-no":
      u = 5;
      break;
    case "deal-breaker":
      u = anyOpponentComplete ? 7 : 4;
      break;
    case "sly-deal":
    case "forced-deal":
      u = 3;
      break;
    case "double-rent":
      u = me.hand.some((c) => c.type === "rent") ? 2 : 0.5;
      break;
    case "debt-collector":
    case "birthday":
      u = 2;
      break;
    default:
      u = 0;
  }
  if (card.type === "rent") u = 1.5;
  if (card.type === "house" || card.type === "hotel") u = 2.5;
  return u * profile.holdValue;
}

export interface ScoredMove {
  cmd: Command;
  score: number;
}

function opponentById(state: GameState, id: string): Player {
  return state.players.find((p) => p.id === id)!;
}

/** Expected income from collecting `amount` from `target` (capped by what they own). */
function expectedPayment(target: Player, amount: number, profile: AIProfile): number {
  return Math.min(amount, assetTotal(target)) * profile.expectedSuccess;
}

export function scoreMove(state: GameState, me: Player, cmd: Command, profile: AIProfile): number {
  const rules = state.rules;
  const myBefore = propertyScore(me, rules);
  const handOverflow = Math.max(0, me.hand.length - 7);
  const card = "cardId" in cmd ? me.hand.find((c) => c.id === cmd.cardId) : undefined;

  const simulate = (): GameState | null => {
    try {
      return applyCommand(state, cmd);
    } catch {
      return null;
    }
  };

  switch (cmd.type) {
    case "BANK": {
      if (!card) return -1;
      // Banking is the fallback; slightly more attractive when the hand is overflowing.
      return card.value - holdUtility(state, me, card, profile) + handOverflow * 0.8 + 0.2;
    }
    case "PLAY_PROPERTY": {
      const next = simulate();
      if (!next) return -100;
      if (next.winnerId === me.id) return WIN_SCORE;
      const nextMe = opponentById(next, me.id);
      return propertyScore(nextMe, rules) - myBefore + 3;
    }
    case "PLAY_BUILDING":
      return (card?.type === "hotel" ? 5 : 3.8) * profile.expectedSuccess + 0.3;
    case "PLAY_PASS_GO":
      return 4.2 + (me.hand.length <= 3 ? 1.5 : 0) - handOverflow;
    case "PLAY_BIRTHDAY": {
      const income = state.players
        .filter((p) => p.id !== me.id)
        .reduce((sum, p) => sum + expectedPayment(p, 2, profile), 0);
      return income - (card ? holdUtility(state, me, card, profile) * 0.5 : 0) + 0.8;
    }
    case "PLAY_DEBT_COLLECTOR": {
      const target = opponentById(state, cmd.targetId);
      return expectedPayment(target, 5, profile) - (card ? holdUtility(state, me, card, profile) * 0.5 : 0) + 0.5;
    }
    case "PLAY_RENT": {
      const base = calculateRent(me, cmd.color, rules);
      const amount = base * 2 ** cmd.doubleCardIds.length;
      const targets = cmd.targetId
        ? [opponentById(state, cmd.targetId)]
        : state.players.filter((p) => p.id !== me.id);
      const income = targets.reduce((sum, p) => sum + expectedPayment(p, amount, profile), 0);
      const doubleCost = cmd.doubleCardIds.length * 1.5;
      return income - doubleCost - (card ? holdUtility(state, me, card, profile) * 0.5 : 0) + 0.5;
    }
    case "PLAY_SLY_DEAL":
    case "PLAY_FORCED_DEAL":
    case "PLAY_DEAL_BREAKER": {
      const next = simulate();
      if (!next) return -100;
      if (next.winnerId === me.id) return WIN_SCORE;
      const target = opponentById(state, cmd.targetId);
      const nextMe = opponentById(next, me.id);
      const nextTarget = opponentById(next, cmd.targetId);
      const gain = propertyScore(nextMe, rules) - myBefore;
      const damage = propertyScore(target, rules) - propertyScore(nextTarget, rules);
      const threat = threatLevel(target, rules);
      const weight = profile.opponentDamageWeight * (1 + profile.blockLeaderBonus * threat);
      if (next.winnerId && next.winnerId !== me.id) return -WIN_SCORE; // never hand the opponent the game
      const net = gain + damage * weight;
      // Don't make trades that leave us worse off.
      if (cmd.type === "PLAY_FORCED_DEAL" && gain <= 0.5) return -5;
      const hold = card ? holdUtility(state, me, card, profile) * 0.4 : 0;
      return net * profile.expectedSuccess - hold - (cmd.type === "PLAY_DEAL_BREAKER" ? 0 : 0.5);
    }
    case "MOVE_PROPERTY":
    case "MOVE_BUILDING": {
      const next = simulate();
      if (!next) return -100;
      if (next.winnerId === me.id) return WIN_SCORE;
      const gain = propertyScore(opponentById(next, me.id), rules) - myBefore;
      // Only rearrange for a clear improvement; keeps rearranging from looping.
      return gain > 0.5 ? gain + 1 : -1;
    }
    default:
      return -1;
  }
}

export function scoreMoves(state: GameState, me: Player, moves: Command[], difficulty: keyof typeof AI_PROFILES, random: () => number): ScoredMove[] {
  const profile = AI_PROFILES[difficulty];
  const scored: ScoredMove[] = [];
  for (const cmd of moves) {
    const raw = scoreMove(state, me, cmd, profile);
    // Only moves that are worthwhile on their own merit are eligible; noise just reorders them.
    // Free rearrangements get no noise so they can never loop.
    if (raw <= 0) continue;
    const free = cmd.type === "MOVE_PROPERTY" || cmd.type === "MOVE_BUILDING";
    scored.push({ cmd, score: raw + (free ? 0 : (random() - 0.5) * profile.noise) });
  }
  return scored;
}
