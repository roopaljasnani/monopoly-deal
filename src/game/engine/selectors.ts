import type { GameState, Player } from "../types/game.types";
import { completeSets } from "./properties";

/**
 * Who must act next? The active player normally; during a pending action it is whoever has a
 * response or a payment to make.
 */
export function getDecisionMakerId(state: GameState): string | null {
  if (state.status !== "playing") return null;
  const p = state.pending;
  if (p) {
    if (p.step === "response") return p.responderId;
    const claim = p.claims[p.claimIndex];
    return claim ? claim.targetId : p.actorId;
  }
  return state.players[state.activePlayerIndex]?.id ?? null;
}

export function getDecisionMaker(state: GameState): Player | null {
  const id = getDecisionMakerId(state);
  return id ? (state.players.find((p) => p.id === id) ?? null) : null;
}

export function bankTotal(player: Player): number {
  return player.bank.reduce((sum, c) => sum + c.value, 0);
}

export function completeSetCount(player: Player, state: GameState): number {
  return completeSets(player, state.rules).length;
}
