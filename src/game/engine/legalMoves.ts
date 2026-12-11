import { ALL_COLORS } from "../cards/propertyGroups";
import type { Card, PropertyColor } from "../types/card.types";
import type { Command } from "../types/command.types";
import type { GameState, Player } from "../types/game.types";
import { isForcedDealTarget, isSlyDealTarget } from "./actionResolver";
import { canPlaceBuilding, isBankable } from "./playCard";
import { canPlaceWild, isSetComplete, isSetFull } from "./properties";
import { calculateRent } from "./rentCalculator";

/**
 * Generates every legal command for the active player's play phase. It only reads the actor's own
 * hand and information that is public at a real table (banks, properties, discard pile).
 * Pass a redacted view (see engine/view.ts) to guarantee no hidden information is used.
 */
export function generateMoves(state: GameState, playerId: string): Command[] {
  const me = state.players.find((p) => p.id === playerId);
  if (!me || state.status !== "playing" || state.pending) return [];
  if (state.players[state.activePlayerIndex]?.id !== playerId || state.turn.phase !== "play") return [];

  const moves: Command[] = [];
  const opponents = state.players.filter((p) => p.id !== playerId);
  const plays = state.turn.playsRemaining;

  // Free rearrangements (don't consume plays).
  moves.push(...generateRearrangements(state, me));

  if (plays <= 0) return moves;

  const doubles = me.hand.filter((c) => c.actionType === "double-rent");

  for (const card of me.hand) {
    if (isBankable(card)) moves.push({ type: "BANK", playerId, cardId: card.id });

    switch (card.type) {
      case "property":
        moves.push({ type: "PLAY_PROPERTY", playerId, cardId: card.id });
        break;
      case "property-wild":
        for (const color of card.colors ?? []) {
          if (canPlaceWild(me, card, color, state.rules))
            moves.push({ type: "PLAY_PROPERTY", playerId, cardId: card.id, color });
        }
        break;
      case "house":
      case "hotel":
        for (const set of me.properties) {
          if (!canPlaceBuilding(card, set, state.rules))
            moves.push({ type: "PLAY_BUILDING", playerId, cardId: card.id, setId: set.id });
        }
        break;
      case "rent":
        moves.push(...generateRent(state, me, card, opponents, doubles, plays));
        break;
      case "action":
        moves.push(...generateAction(state, me, card, opponents));
        break;
      default:
        break;
    }
  }
  return moves;
}

function generateRent(
  state: GameState,
  me: Player,
  card: Card,
  opponents: Player[],
  doubles: Card[],
  plays: number,
): Command[] {
  const out: Command[] = [];
  const colors: PropertyColor[] = card.anyColor ? ALL_COLORS : (card.colors ?? []);
  const maxDoubles = Math.min(doubles.length, plays - 1, 2);
  const doubleCounts = maxDoubles > 0 ? [0, maxDoubles] : [0];
  for (const color of colors) {
    if (calculateRent(me, color, state.rules) <= 0) continue;
    for (const n of doubleCounts) {
      const doubleCardIds = doubles.slice(0, n).map((c) => c.id);
      if (card.anyColor && state.rules.anyColorRentTargetsOnePlayer) {
        for (const t of opponents) {
          out.push({ type: "PLAY_RENT", playerId: me.id, cardId: card.id, color, doubleCardIds, targetId: t.id });
        }
      } else if (opponents.length > 0) {
        out.push({ type: "PLAY_RENT", playerId: me.id, cardId: card.id, color, doubleCardIds });
      }
    }
  }
  return out;
}

function generateAction(state: GameState, me: Player, card: Card, opponents: Player[]): Command[] {
  const out: Command[] = [];
  const playerId = me.id;
  switch (card.actionType) {
    case "pass-go":
      out.push({ type: "PLAY_PASS_GO", playerId, cardId: card.id });
      break;
    case "birthday":
      if (opponents.length > 0) out.push({ type: "PLAY_BIRTHDAY", playerId, cardId: card.id });
      break;
    case "debt-collector":
      for (const t of opponents) out.push({ type: "PLAY_DEBT_COLLECTOR", playerId, cardId: card.id, targetId: t.id });
      break;
    case "sly-deal":
      for (const t of opponents) {
        for (const set of t.properties) {
          for (const c of set.cards) {
            if (isSlyDealTarget(state, t, c.id)) {
              out.push({ type: "PLAY_SLY_DEAL", playerId, cardId: card.id, targetId: t.id, targetCardId: c.id });
            }
          }
        }
      }
      break;
    case "forced-deal":
      for (const t of opponents) {
        for (const theirSet of t.properties) {
          for (const theirs of theirSet.cards) {
            if (!isForcedDealTarget(state, t, theirs.id)) continue;
            for (const mySet of me.properties) {
              for (const mine of mySet.cards) {
                out.push({
                  type: "PLAY_FORCED_DEAL",
                  playerId,
                  cardId: card.id,
                  targetId: t.id,
                  giveCardId: mine.id,
                  takeCardId: theirs.id,
                });
              }
            }
          }
        }
      }
      break;
    case "deal-breaker":
      for (const t of opponents) {
        for (const set of t.properties) {
          if (isSetComplete(set, state.rules)) {
            out.push({ type: "PLAY_DEAL_BREAKER", playerId, cardId: card.id, targetId: t.id, setId: set.id });
          }
        }
      }
      break;
    default:
      break; // Just Say No and Double the Rent can only be banked
  }
  return out;
}

function generateRearrangements(state: GameState, me: Player): Command[] {
  const out: Command[] = [];
  for (const set of me.properties) {
    for (const card of set.cards) {
      if (card.type !== "property-wild") continue;
      for (const target of me.properties) {
        if (target.id === set.id || isSetFull(target) || !canPlaceWild(me, card, target.color, state.rules, target.id))
          continue;
        out.push({ type: "MOVE_PROPERTY", playerId: me.id, cardId: card.id, toSetId: target.id });
      }
      for (const color of card.colors ?? []) {
        if (color === set.color || me.properties.some((p) => p.color === color && !isSetFull(p))) continue;
        if (canPlaceWild(me, card, color, state.rules))
          out.push({ type: "MOVE_PROPERTY", playerId: me.id, cardId: card.id, color });
      }
    }
    // Buildings are not shuffled around for convenience: one can only be moved once its set has been broken up
    // (a property was stolen or paid away) and it would otherwise sit unused. A House under a Hotel has to stay
    // put until the Hotel moves.
    if (isSetComplete(set, state.rules)) continue;
    const buildings = [set.hotel ? null : set.house, set.hotel].filter((c): c is Card => !!c);
    for (const card of buildings) {
      for (const target of me.properties) {
        if (target.id === set.id || canPlaceBuilding(card, target, state.rules)) continue;
        out.push({ type: "MOVE_BUILDING", playerId: me.id, cardId: card.id, toSetId: target.id });
      }
    }
  }
  return out;
}
