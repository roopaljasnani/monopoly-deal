import type { GameState } from "../types/game.types";
import { hasWon } from "./properties";
import { getPlayer, log } from "./stateHelpers";

/**
 * Checks (and applies) the win condition for the given players, in order of priority.
 * Called after every property transfer or arrangement. Returns true if the game just ended.
 */
export function checkWinCondition(s: GameState, ...playerIds: string[]): boolean {
  if (s.status === "finished") return true;
  for (const id of playerIds) {
    const player = getPlayer(s, id);
    if (hasWon(player, s.rules)) {
      s.status = "finished";
      s.winnerId = player.id;
      // Any in-flight action ends with the game: its cards go to the discard pile.
      if (s.pending) {
        s.discardPile.push(...s.pending.cards);
        s.pending = null;
      }
      log(s, "win", `${player.name} has three complete property sets and wins the game!`, player.id);
      return true;
    }
  }
  return false;
}
