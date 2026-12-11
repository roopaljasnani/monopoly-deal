import { PROPERTY_GROUPS } from "../../game/cards/propertyGroups";
import { tryApplyCommand } from "../../game/engine/gameReducer";
import { calculateSetRent } from "../../game/engine/rentCalculator";
import { isSetComplete, locateOnTable } from "../../game/engine/properties";
import type { Card, PropertyColor } from "../../game/types/card.types";
import type { Command } from "../../game/types/command.types";
import type { Claim, GameState, Player, PropertySet } from "../../game/types/game.types";

export const colorLabel = (c: PropertyColor) => PROPERTY_GROUPS[c].label;

export function playerById(game: GameState, id: string): Player {
  return game.players.find((p) => p.id === id)!;
}

export function setStatus(set: PropertySet, game: GameState) {
  const size = PROPERTY_GROUPS[set.color].setSize;
  return { count: set.cards.length, size, complete: isSetComplete(set, game.rules), rent: calculateSetRent(set, game.rules) };
}

export function cardNameOn(player: Player, cardId: string): string {
  return locateOnTable(player, cardId)?.card.name ?? "a card";
}

/** Plain-English description of what a claim will do to its target. */
export function describeClaim(game: GameState, actorId: string, claim: Claim): string {
  const actor = playerById(game, actorId);
  const target = playerById(game, claim.targetId);
  switch (claim.kind) {
    case "payment":
      return `${target.name} owes ${actor.name} M${claim.amount} (${claim.reason})`;
    case "sly-deal":
      return `${actor.name} wants to steal ${target.name}'s ${cardNameOn(target, claim.cardId)}`;
    case "forced-deal":
      return `${actor.name} wants to swap ${cardNameOn(actor, claim.giveCardId)} for ${target.name}'s ${cardNameOn(target, claim.takeCardId)}`;
    case "deal-breaker": {
      const set = target.properties.find((s) => s.id === claim.setId);
      return `${actor.name} wants to take ${target.name}'s ${set ? colorLabel(set.color) : ""} set`;
    }
  }
}

export const sum = (cards: Card[]) => cards.reduce((t, c) => t + c.value, 0);

/** Would playing this move end the game in the player's favour? (Plays it on a copy of the state.) */
export function winsGame(game: GameState, playerId: string, move: Command): boolean {
  const r = tryApplyCommand(game, move);
  return r.ok && r.state.status === "finished" && r.state.winnerId === playerId;
}

/**
 * What happened since the viewer's previous turn ended, for the start of their next one.
 * (Their own turn's events and plain draws are left out.)
 */
export function recapForTurnStart(game: GameState, myId: string): string[] {
  const h = game.history;
  const turns = h.map((e, i) => ({ e, i })).filter((x) => x.e.kind === "turn");
  const cur = turns.at(-1);
  if (!cur || cur.e.playerId !== myId) return [];
  // The first player's opening turn is not marked, so "since last time" starts at the previous
  // turn boundary (whoever played in between), not at the beginning of the game.
  const prev = turns.at(-2);
  const start = prev ? prev.i + 1 : 0;
  return h
    .slice(start, cur.i)
    .filter((e) => e.kind !== "turn" && e.kind !== "draw")
    .filter((e) => e.kind !== "info" || !!e.playerId || /reshuffle/i.test(e.message))
    .filter((e) => !(e.playerId === myId && (e.kind === "bank" || e.kind === "property" || e.kind === "action")))
    .map((e) => e.message);
}
