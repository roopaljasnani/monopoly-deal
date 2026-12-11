import type { Command } from "../types/command.types";
import type { GameState } from "../types/game.types";
import {
  declineResponse,
  playBirthday,
  playDealBreaker,
  playDebtCollector,
  playForcedDeal,
  playPassGo,
  playRent,
  playSlyDeal,
  respondJustSayNo,
  submitPayment,
} from "./actionResolver";
import { GameRuleError, rule } from "./errors";
import { bankCard, moveBuilding, moveProperty, playBuilding, playProperty } from "./playCard";
import { getActivePlayer } from "./stateHelpers";
import { discardExcessCards, drawForTurn, endTurn } from "./turnManager";

function execute(s: GameState, cmd: Command): void {
  rule(s.status === "playing", "The game is not in progress");
  switch (cmd.type) {
    case "DRAW":
      rule(!s.pending, "Resolve the current action first");
      rule(getActivePlayer(s).id === cmd.playerId, "It's not your turn");
      return drawForTurn(s);
    case "BANK":
      return bankCard(s, cmd.playerId, cmd.cardId);
    case "PLAY_PROPERTY":
      return playProperty(s, cmd.playerId, cmd.cardId, cmd.color, cmd.setId);
    case "PLAY_BUILDING":
      return playBuilding(s, cmd.playerId, cmd.cardId, cmd.setId);
    case "PLAY_PASS_GO":
      return playPassGo(s, cmd.playerId, cmd.cardId);
    case "PLAY_BIRTHDAY":
      return playBirthday(s, cmd.playerId, cmd.cardId);
    case "PLAY_DEBT_COLLECTOR":
      return playDebtCollector(s, cmd.playerId, cmd.cardId, cmd.targetId);
    case "PLAY_SLY_DEAL":
      return playSlyDeal(s, cmd.playerId, cmd.cardId, cmd.targetId, cmd.targetCardId);
    case "PLAY_FORCED_DEAL":
      return playForcedDeal(s, cmd.playerId, cmd.cardId, cmd.targetId, cmd.giveCardId, cmd.takeCardId);
    case "PLAY_DEAL_BREAKER":
      return playDealBreaker(s, cmd.playerId, cmd.cardId, cmd.targetId, cmd.setId);
    case "PLAY_RENT":
      return playRent(s, cmd.playerId, {
        cardId: cmd.cardId,
        color: cmd.color,
        doubleCardIds: cmd.doubleCardIds,
        ...(cmd.targetId ? { targetId: cmd.targetId } : {}),
      });
    case "MOVE_PROPERTY":
      return moveProperty(s, cmd.playerId, cmd.cardId, cmd.toSetId, cmd.color);
    case "MOVE_BUILDING":
      return moveBuilding(s, cmd.playerId, cmd.cardId, cmd.toSetId);
    case "RESPOND_JUST_SAY_NO":
      return respondJustSayNo(s, cmd.playerId, cmd.cardId);
    case "DECLINE_RESPONSE":
      return declineResponse(s, cmd.playerId);
    case "PAY":
      return submitPayment(s, cmd.playerId, cmd.cardIds);
    case "END_TURN":
      rule(getActivePlayer(s).id === cmd.playerId, "It's not your turn");
      return endTurn(s);
    case "DISCARD":
      rule(getActivePlayer(s).id === cmd.playerId, "It's not your turn");
      return discardExcessCards(s, cmd.cardIds);
  }
}

/**
 * The single entry point for changing the game. Pure: the input state is never mutated, and a
 * rule violation throws `GameRuleError` leaving the caller's state untouched.
 */
export function applyCommand(state: GameState, cmd: Command): GameState {
  const draft = structuredClone(state);
  execute(draft, cmd);
  return draft;
}

export type CommandResult = { ok: true; state: GameState } | { ok: false; error: string };

export function tryApplyCommand(state: GameState, cmd: Command): CommandResult {
  try {
    return { ok: true, state: applyCommand(state, cmd) };
  } catch (e) {
    if (e instanceof GameRuleError) return { ok: false, error: e.message };
    throw e;
  }
}
