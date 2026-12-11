import { HAND_LIMIT, PLAYS_PER_TURN, type GameState } from "../types/game.types";
import { rule } from "./errors";
import { drawCards, getActivePlayer, log } from "./stateHelpers";

export function advanceTurn(s: GameState): void {
  s.activePlayerIndex = (s.activePlayerIndex + 1) % s.players.length;
  s.turn = {
    phase: "draw",
    playsRemaining: PLAYS_PER_TURN,
    cardsPlayed: 0,
    turnNumber: s.turn.turnNumber + 1,
  };
  const p = getActivePlayer(s);
  log(s, "turn", `${p.name}'s turn.`, p.id);
}

/** Step 1: draw two cards, or five when starting the turn with an empty hand. */
export function drawForTurn(s: GameState): void {
  rule(s.turn.phase === "draw", "You have already drawn this turn");
  const player = getActivePlayer(s);
  const count = player.hand.length === 0 ? 5 : 2;
  const drawn = drawCards(s, player, count);
  s.turn.phase = "play";
  log(s, "draw", `${player.name} drew ${drawn.length} card${drawn.length === 1 ? "" : "s"}.`, player.id);
}

/**
 * Step 3: end the turn. An emptied hand is refilled with 5 cards first, so the next turn still
 * starts with the usual 2. Players over the hand limit must discard before the turn passes.
 */
export function endTurn(s: GameState): void {
  rule(s.turn.phase === "play", s.turn.phase === "draw" ? "Draw your cards first" : "Finish discarding first");
  rule(!s.pending, "Resolve the current action first");
  const player = getActivePlayer(s);
  if (player.hand.length === 0) {
    const drawn = drawCards(s, player, 5);
    if (drawn.length > 0) log(s, "draw", `${player.name} drew ${drawn.length} card${drawn.length === 1 ? "" : "s"} to refill an empty hand.`, player.id);
  }
  if (player.hand.length > HAND_LIMIT) {
    s.turn.phase = "discard";
    log(s, "info", `${player.name} must discard down to ${HAND_LIMIT} cards.`, player.id);
    return;
  }
  advanceTurn(s);
}

export function discardExcessCards(s: GameState, cardIds: string[]): void {
  rule(s.turn.phase === "discard", "You don't need to discard");
  const player = getActivePlayer(s);
  const excess = player.hand.length - HAND_LIMIT;
  rule(new Set(cardIds).size === cardIds.length, "Each card can only be discarded once");
  rule(cardIds.length === excess, `Discard exactly ${excess} card${excess === 1 ? "" : "s"}`);
  for (const id of cardIds) {
    const i = player.hand.findIndex((c) => c.id === id);
    rule(i >= 0, "That card is not in your hand");
    s.discardPile.push(player.hand.splice(i, 1)[0]!);
  }
  log(s, "info", `${player.name} discarded ${excess} card${excess === 1 ? "" : "s"}.`, player.id);
  advanceTurn(s);
}
