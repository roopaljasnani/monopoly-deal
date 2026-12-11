import type { Card } from "../types/card.types";
import type { GameEventKind, GameState, Player, PropertySet } from "../types/game.types";
import { rule } from "./errors";
import { shuffle } from "../../utils/shuffle";

/* Helpers below operate on a *draft* GameState (a structuredClone owned by the current command). */

export function newId(s: GameState, prefix: string): string {
  s.idCounter += 1;
  return `${prefix}-${s.idCounter}`;
}

export function getPlayer(s: GameState, playerId: string): Player {
  const p = s.players.find((pl) => pl.id === playerId);
  rule(p, `Unknown player ${playerId}`);
  return p;
}

export function getActivePlayer(s: GameState): Player {
  const p = s.players[s.activePlayerIndex];
  rule(p, "No active player");
  return p;
}

/** Opponents in turn order starting from the player after `playerId`. */
export function opponentsInTurnOrder(s: GameState, playerId: string): Player[] {
  const idx = s.players.findIndex((p) => p.id === playerId);
  const ordered: Player[] = [];
  for (let i = 1; i < s.players.length; i++) {
    const p = s.players[(idx + i) % s.players.length];
    if (p) ordered.push(p);
  }
  return ordered;
}

export function log(s: GameState, kind: GameEventKind, message: string, playerId?: string): void {
  s.idCounter += 1;
  s.history.push({ seq: s.idCounter, turnNumber: s.turn.turnNumber, kind, message, playerId });
  if (s.history.length > 600) s.history.splice(0, s.history.length - 600);
}

export function takeFromHand(player: Player, cardId: string): Card {
  const i = player.hand.findIndex((c) => c.id === cardId);
  rule(i >= 0, "That card is not in your hand");
  return player.hand.splice(i, 1)[0] as Card;
}

export function findInHand(player: Player, cardId: string): Card {
  const c = player.hand.find((x) => x.id === cardId);
  rule(c, "That card is not in your hand");
  return c;
}

export function findSet(player: Player, setId: string): PropertySet {
  const set = player.properties.find((x) => x.id === setId);
  rule(set, "Unknown property set");
  return set;
}

/** Draws up to `count` cards, reshuffling the discard pile into the draw pile when it runs out. */
export function drawCards(s: GameState, player: Player, count: number): Card[] {
  const drawn: Card[] = [];
  for (let i = 0; i < count; i++) {
    if (s.drawPile.length === 0) {
      if (s.discardPile.length === 0) break;
      const result = shuffle(s.discardPile, s.rngState);
      s.drawPile = result.items;
      s.rngState = result.rngState;
      s.discardPile = [];
      log(s, "info", "The discard pile was reshuffled into a new draw pile.");
    }
    const card = s.drawPile.shift();
    if (!card) break;
    player.hand.push(card);
    drawn.push(card);
  }
  return drawn;
}
