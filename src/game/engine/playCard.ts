import { PROPERTY_GROUPS } from "../cards/propertyGroups";
import type { Card, PropertyColor } from "../types/card.types";
import type { GameState, Player, PropertySet, RuleOptions } from "../types/game.types";
import { rule } from "./errors";
import {
  addPropertyToPlayer,
  canPlaceWild,
  canRepresent,
  cleanupSets,
  detachFromTable,
  isPropertyCard,
  isSetComplete,
  isSetFull,
  locateOnTable,
} from "./properties";
import { findInHand, findSet, getActivePlayer, log, takeFromHand } from "./stateHelpers";
import { checkWinCondition } from "./winCondition";

/** Common guard for anything the active player does during their play phase. */
export function assertPlayPhase(s: GameState, playerId: string): Player {
  rule(s.status === "playing", "The game is over");
  rule(!s.pending, "Resolve the current action first");
  const active = getActivePlayer(s);
  rule(active.id === playerId, "It's not your turn");
  rule(s.turn.phase !== "draw", "Draw your cards first");
  rule(s.turn.phase === "play", "You can't play cards right now");
  return active;
}

/** Guard for anything that consumes plays. */
export function assertCanPlay(s: GameState, playerId: string, plays = 1): Player {
  const player = assertPlayPhase(s, playerId);
  rule(s.turn.playsRemaining >= plays, "You have no plays remaining this turn");
  return player;
}

export function spendPlays(s: GameState, n: number): void {
  s.turn.playsRemaining -= n;
  s.turn.cardsPlayed += n;
}

export function isBankable(card: Card): boolean {
  return card.type !== "property" && card.type !== "property-wild" && card.type !== "hidden";
}

export function bankCard(s: GameState, playerId: string, cardId: string): void {
  const player = assertCanPlay(s, playerId);
  const card = findInHand(player, cardId);
  rule(isBankable(card), "Property cards can't be banked");
  takeFromHand(player, cardId);
  player.bank.push(card);
  spendPlays(s, 1);
  const isAction = card.type !== "money";
  log(
    s,
    "bank",
    isAction ? `${player.name} banked ${card.name} as M${card.value}.` : `${player.name} banked M${card.value}.`,
    player.id,
  );
}

export function playProperty(
  s: GameState,
  playerId: string,
  cardId: string,
  color?: PropertyColor,
  setId?: string,
): void {
  const player = assertCanPlay(s, playerId);
  const card = findInHand(player, cardId);
  rule(isPropertyCard(card), "That isn't a property card");
  const chosen = card.type === "property" ? card.colors?.[0] : color;
  rule(chosen, "Choose a colour for this Wild card");
  rule(canRepresent(card, chosen), `${card.name} can't be played as ${PROPERTY_GROUPS[chosen].label}`);
  rule(
    card.type === "property" || canPlaceWild(player, card, chosen, s.rules, setId),
    `A Wild has to go on a ${PROPERTY_GROUPS[chosen].label} property – you don't have one on the table yet`,
  );
  if (setId) {
    const set = findSet(player, setId);
    rule(set.color === chosen, "That set is a different colour");
    rule(!isSetFull(set), "That set is already full");
  }
  takeFromHand(player, cardId);
  addPropertyToPlayer(s, player, card, chosen, setId);
  spendPlays(s, 1);
  log(s, "property", `${player.name} played ${card.name} as ${PROPERTY_GROUPS[chosen].label}.`, player.id);
  checkWinCondition(s, player.id);
}

/** Returns a human-readable reason the building can't go on the set, or null if it can. */
export function canPlaceBuilding(card: Card, set: PropertySet, rules: RuleOptions): string | null {
  if (!PROPERTY_GROUPS[set.color].allowsBuildings) return "Railroads and Utilities can't have buildings";
  if (!isSetComplete(set, rules)) return "Buildings can only go on complete sets";
  if (card.type === "house") return set.house ? "That set already has a House" : null;
  if (card.type === "hotel") {
    if (!set.house) return "A Hotel needs a House first";
    return set.hotel ? "That set already has a Hotel" : null;
  }
  return "That isn't a House or Hotel";
}

export function playBuilding(s: GameState, playerId: string, cardId: string, setId: string): void {
  const player = assertCanPlay(s, playerId);
  const card = findInHand(player, cardId);
  rule(card.type === "house" || card.type === "hotel", "That isn't a House or Hotel");
  const set = findSet(player, setId);
  const problem = canPlaceBuilding(card, set, s.rules);
  rule(!problem, problem ?? "");
  takeFromHand(player, cardId);
  if (card.type === "house") set.house = card;
  else set.hotel = card;
  spendPlays(s, 1);
  log(
    s,
    "property",
    `${player.name} added a ${card.name} to their ${PROPERTY_GROUPS[set.color].label} set.`,
    player.id,
  );
}

/** Free action: rearrange properties/wilds between sets during your own turn. */
export function moveProperty(
  s: GameState,
  playerId: string,
  cardId: string,
  toSetId?: string,
  color?: PropertyColor,
): void {
  const player = assertPlayPhase(s, playerId);
  const loc = locateOnTable(player, cardId);
  rule(loc && loc.where === "property" && loc.set, "That property isn't on your table");
  const card = loc.card;
  let targetColor: PropertyColor;
  if (toSetId) {
    const target = findSet(player, toSetId);
    rule(target.id !== loc.set.id, "It's already in that set");
    rule(!isSetFull(target), "That set is already full");
    targetColor = target.color;
  } else {
    rule(color, "Choose a colour or a set");
    targetColor = color;
  }
  rule(canRepresent(card, targetColor), `${card.name} can't represent ${PROPERTY_GROUPS[targetColor].label}`);
  rule(
    canPlaceWild(player, card, targetColor, s.rules, toSetId),
    `A Wild has to stay on a ${PROPERTY_GROUPS[targetColor].label} property – you don't have one on the table`,
  );
  const sourceColor = loc.set.color;
  if (!toSetId && sourceColor === targetColor) return; // nothing to do

  detachFromTable(player, cardId);
  cleanupSets(player, s.rules);
  addPropertyToPlayer(s, player, card, targetColor, toSetId);
  log(s, "property", `${player.name} moved ${card.name} to ${PROPERTY_GROUPS[targetColor].label}.`, player.id);
  checkWinCondition(s, player.id);
}

/** Free action: move a House/Hotel between eligible complete sets. */
export function moveBuilding(s: GameState, playerId: string, cardId: string, toSetId: string): void {
  const player = assertPlayPhase(s, playerId);
  const loc = locateOnTable(player, cardId);
  rule(loc && (loc.where === "house" || loc.where === "hotel") && loc.set, "That building isn't on your table");
  const from = loc.set;
  const to = findSet(player, toSetId);
  rule(from.id !== to.id, "It's already on that set");
  rule(!isSetComplete(from, s.rules), "A House or Hotel stays where it is while its set is complete");
  if (loc.where === "house") rule(!from.hotel, "Move the Hotel before the House beneath it");
  const problem = canPlaceBuilding(loc.card, to, s.rules);
  rule(!problem, problem ?? "");
  if (loc.where === "house") {
    delete from.house;
    to.house = loc.card;
  } else {
    delete from.hotel;
    to.hotel = loc.card;
  }
  log(
    s,
    "property",
    `${player.name} moved a ${loc.card.name} to their ${PROPERTY_GROUPS[to.color].label} set.`,
    player.id,
  );
}
