import type { Card } from "../types/card.types";
import type { Command } from "../types/command.types";
import type { Difficulty, GameState, Player } from "../types/game.types";
import { redactForPlayer } from "../engine/view";
import { getDecisionMakerId } from "../engine/selectors";
import { isSetComplete } from "../engine/properties";
import { choosePayment } from "./choosePayment";
import { AI_PROFILES } from "./difficulty";
import { scoreMoves, type ScoredMove } from "./evaluateMoves";
import { generateMoves } from "../engine/legalMoves";
import { assetTotal, lossIfRemoved, propertyScore } from "./positionValue";

/**
 * The AI's single public entry point. Given the *real* game state it:
 *   1. redacts it to what `playerId` is allowed to know (no foreign hands, no deck order),
 *   2. decides the next command for whatever decision currently belongs to that player.
 *
 * Returns null when it isn't this player's decision. Pacing/delays live in the UI layer.
 */
export function chooseCommand(
  fullState: GameState,
  playerId: string,
  difficulty: Difficulty,
  random: () => number = Math.random,
): Command | null {
  if (getDecisionMakerId(fullState) !== playerId) return null;
  const state = redactForPlayer(fullState, playerId);
  const me = state.players.find((p) => p.id === playerId)!;

  if (state.pending) {
    return state.pending.step === "response"
      ? chooseResponse(state, me, difficulty, random)
      : choosePaymentCommand(state, me, difficulty, random);
  }

  switch (state.turn.phase) {
    case "draw":
      return { type: "DRAW", playerId };
    case "discard":
      return { type: "DISCARD", playerId, cardIds: chooseDiscards(state, me, me.hand.length - 7) };
    case "play":
      return choosePlay(state, me, difficulty, random) ?? { type: "END_TURN", playerId };
  }
}

/* ------------------------------------- play phase ------------------------------------- */

function choosePlay(state: GameState, me: Player, difficulty: Difficulty, random: () => number): Command | null {
  const moves = generateMoves(state, me.id);
  if (moves.length === 0) return null;
  if (difficulty === "easy") return chooseEasy(state, me, moves, random);

  const scored = scoreMoves(state, me, moves, difficulty, random);
  if (scored.length === 0) return null;
  return best(scored).cmd;
}

function best(scored: ScoredMove[]): ScoredMove {
  return scored.reduce((a, b) => (b.score > a.score ? b : a));
}

function pick<T>(items: T[], random: () => number): T | undefined {
  return items[Math.floor(random() * items.length)];
}

/** Easy: places properties first, otherwise mostly banks; occasionally throws an action card. */
function chooseEasy(state: GameState, me: Player, moves: Command[], random: () => number): Command | null {
  const profile = AI_PROFILES.easy;
  const winning = scoreMoves(
    state,
    me,
    moves.filter((m) => m.type === "PLAY_PROPERTY"),
    "easy",
    random,
  );
  const win = winning.find((m) => m.score > 50000);
  if (win) return win.cmd;

  const props = moves.filter((m) => m.type === "PLAY_PROPERTY");
  if (props.length > 0) return pick(props, random) ?? null;

  const actions = scoreMoves(
    state,
    me,
    moves.filter(
      (m) =>
        m.type !== "BANK" && m.type !== "PLAY_PROPERTY" && m.type !== "MOVE_PROPERTY" && m.type !== "MOVE_BUILDING",
    ),
    "easy",
    random,
  ).filter((m) => m.score > 1.5);
  if (actions.length > 0 && random() > profile.actionUsePenalty) return pick(actions, random)?.cmd ?? null;

  const banks = moves.filter((m) => m.type === "BANK");
  // Prefer banking plain money over action cards.
  const money = banks.filter((m) => m.type === "BANK" && me.hand.find((c) => c.id === m.cardId)?.type === "money");
  return pick(money.length > 0 ? money : banks, random) ?? null;
}

/* --------------------------------------- responses --------------------------------------- */

function chooseResponse(state: GameState, me: Player, difficulty: Difficulty, random: () => number): Command {
  const p = state.pending!;
  const jsn = me.hand.find((c) => c.actionType === "just-say-no");
  const decline: Command = { type: "DECLINE_RESPONSE", playerId: me.id };
  if (!jsn) return decline;
  if (p.chain.length > 0 && !state.rules.justSayNoCanBeCountered) return decline; // a "No" is final

  const claim = p.claims[p.claimIndex]!;
  const actor = state.players.find((x) => x.id === p.actorId)!;
  const target = state.players.find((x) => x.id === claim.targetId)!;
  const profile = AI_PROFILES[difficulty];

  // The stake is what's at risk for the target (and equally what the actor stands to gain).
  let stake = 0;
  switch (claim.kind) {
    case "payment":
      stake = Math.min(claim.amount, assetTotal(target));
      break;
    case "sly-deal":
      stake = Math.max(1, lossIfRemoved(target, claim.cardId, state.rules));
      break;
    case "forced-deal":
      stake = Math.max(1, lossIfRemoved(target, claim.takeCardId, state.rules) - 1);
      break;
    case "deal-breaker":
      stake = 30;
      break;
  }

  // Our own JSNs: with several, we can afford to be more liberal.
  const spare = me.hand.filter((c) => c.actionType === "just-say-no").length - 1;
  const threshold = Math.max(1.5, profile.jsnThreshold - spare);
  // Countering a Just Say No is the same decision seen from the other side.
  const iAmTarget = me.id === target.id;
  const wins = iAmTarget ? propertyScore(target, state.rules) : propertyScore(actor, state.rules);
  const nearWin = wins > 25;

  let respond = stake >= threshold || (claim.kind !== "payment" && nearWin && stake >= 2);
  if (difficulty === "easy") respond = stake >= 2 && random() < 0.5;
  if (difficulty === "medium" && claim.kind === "payment") respond = stake >= threshold + 1;
  return respond ? { type: "RESPOND_JUST_SAY_NO", playerId: me.id, cardId: jsn.id } : decline;
}

function choosePaymentCommand(state: GameState, me: Player, difficulty: Difficulty, random: () => number): Command {
  const claim = state.pending!.claims[state.pending!.claimIndex]!;
  const amount = claim.kind === "payment" ? claim.amount : 0;
  return { type: "PAY", playerId: me.id, cardIds: choosePayment(state, me.id, amount, difficulty, random) };
}

/* ---------------------------------------- discards ---------------------------------------- */

function keepScore(state: GameState, me: Player, card: Card): number {
  switch (card.type) {
    case "property":
    case "property-wild":
      return 12;
    case "money":
      return card.value * 0.9;
    case "rent":
      return me.properties.some((s) => card.anyColor || card.colors?.includes(s.color)) ? 6 : 3;
    case "house":
    case "hotel":
      return me.properties.some((s) => isSetComplete(s, state.rules)) ? 6 : 2.5;
    default:
      switch (card.actionType) {
        case "just-say-no":
          return 9;
        case "deal-breaker":
          return 8;
        case "sly-deal":
        case "forced-deal":
          return 5.5;
        case "debt-collector":
        case "birthday":
          return 4.5;
        case "pass-go":
          return 2.5;
        default:
          return 2;
      }
  }
}

function chooseDiscards(state: GameState, me: Player, count: number): string[] {
  return [...me.hand]
    .sort((a, b) => keepScore(state, me, a) - keepScore(state, me, b))
    .slice(0, count)
    .map((c) => c.id);
}
