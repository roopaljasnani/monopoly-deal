import type { PropertyColor } from "./card.types";

/**
 * Every state change in the game goes through one of these commands. Humans (via the UI) and
 * AI players issue exactly the same commands, so both are bound by the same rules.
 */
export type Command =
  | { type: "DRAW"; playerId: string }
  | { type: "BANK"; playerId: string; cardId: string }
  /** Place a property / wild. `color` is required for wilds. `setId` picks an existing set. */
  | { type: "PLAY_PROPERTY"; playerId: string; cardId: string; color?: PropertyColor; setId?: string }
  | { type: "PLAY_BUILDING"; playerId: string; cardId: string; setId: string }
  | { type: "PLAY_PASS_GO"; playerId: string; cardId: string }
  | { type: "PLAY_BIRTHDAY"; playerId: string; cardId: string }
  | { type: "PLAY_DEBT_COLLECTOR"; playerId: string; cardId: string; targetId: string }
  | { type: "PLAY_SLY_DEAL"; playerId: string; cardId: string; targetId: string; targetCardId: string }
  | {
      type: "PLAY_FORCED_DEAL";
      playerId: string;
      cardId: string;
      targetId: string;
      giveCardId: string;
      takeCardId: string;
    }
  | { type: "PLAY_DEAL_BREAKER"; playerId: string; cardId: string; targetId: string; setId: string }
  | {
      type: "PLAY_RENT";
      playerId: string;
      cardId: string;
      color: PropertyColor;
      /** Double the Rent cards to play alongside (0–2). */
      doubleCardIds: string[];
      /** Required for Any-Colour Rent (one player). */
      targetId?: string;
    }
  /** Free rearrangement during your own turn. Provide `toSetId` or (`color` for a brand new set). */
  | { type: "MOVE_PROPERTY"; playerId: string; cardId: string; toSetId?: string; color?: PropertyColor }
  | { type: "MOVE_BUILDING"; playerId: string; cardId: string; toSetId: string }
  | { type: "RESPOND_JUST_SAY_NO"; playerId: string; cardId: string }
  | { type: "DECLINE_RESPONSE"; playerId: string }
  | { type: "PAY"; playerId: string; cardIds: string[] }
  | { type: "END_TURN"; playerId: string }
  | { type: "DISCARD"; playerId: string; cardIds: string[] };
