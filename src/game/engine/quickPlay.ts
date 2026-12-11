import type { Card } from "../types/card.types";
import type { Command } from "../types/command.types";
import type { GameState } from "../types/game.types";
import { tryApplyCommand } from "./gameReducer";
import { generateMoves } from "./legalMoves";

/** Would playing this move end the game in the player's favour? (Plays it on a copy of the state.) */
export function winsGame(game: GameState, playerId: string, move: Command): boolean {
  const r = tryApplyCommand(game, move);
  return r.ok && r.state.status === "finished" && r.state.winnerId === playerId;
}

/**
 * The single obvious play for a card, if there is one – the one a UI can make on a plain click without
 * asking. Everything else (a choice of colour, target or "bank it or play it?") returns null.
 *
 *  - money                         -> bank it
 *  - a plain property              -> put it on the table
 *  - a House/Hotel with no set     -> bank it
 *  - a Wild that wins the game     -> play it as the winning colour
 *
 * Rent, Sly Deal, Deal Breaker, Forced Deal, Just Say No… are deliberately never auto-banked: you may
 * well be holding them until they become playable.
 */
export function quickPlay(game: GameState, playerId: string, card: Card, moves?: Command[]): Command | null {
  const mine = (moves ?? generateMoves(game, playerId)).filter((m) => "cardId" in m && m.cardId === card.id);
  switch (card.type) {
    case "money":
      return mine.find((m) => m.type === "BANK") ?? null;
    case "property":
      return mine.find((m) => m.type === "PLAY_PROPERTY") ?? null;
    case "house":
    case "hotel":
      return mine.length > 0 && mine.every((m) => m.type === "BANK") ? mine[0]! : null;
    case "property-wild":
      return mine.find((m) => m.type === "PLAY_PROPERTY" && winsGame(game, playerId, m)) ?? null;
    default:
      return null;
  }
}
