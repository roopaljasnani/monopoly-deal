import type { Card, PropertyColor } from "./card.types";

export type Difficulty = "easy" | "medium" | "hard";
export type GameMode = "computer" | "pass-and-play" | "online";
export type PlayerType = "human" | "ai";

export interface PropertySet {
  id: string;
  /** The colour this set currently represents. Wild cards in the set take on this colour. */
  color: PropertyColor;
  cards: Card[];
  house?: Card;
  hotel?: Card;
}

export interface Player {
  id: string;
  name: string;
  type: PlayerType;
  difficulty?: Difficulty;
  /** Avatar / seat colour key (UI maps it to a swatch). */
  avatar: string;
  hand: Card[];
  /** Money and banked action cards. */
  bank: Card[];
  properties: PropertySet[];
}

export type TurnPhase = "draw" | "play" | "discard";

export interface RuleOptions {
  /**
   * Printed Forced Deal / Sly Deal text: you may not TAKE a property that is part of a complete set.
   * (Your own property may be given freely.) Set to `false` for a looser house rule.
   */
  forcedDealProtectsCompleteSets: boolean;
  /** Official rules: an Any-Colour Rent card charges a single chosen player. */
  anyColorRentTargetsOnePlayer: boolean;
  /** If false, a set must contain at least one non-wild card to be complete. */
  wildOnlySetsComplete: boolean;
  /**
   * The Multicolour ("full") Wild can't sit on its own: it goes on a set that already holds another card, and
   * follows to another set if those cards are taken. Two-colour Wilds may start a set by themselves. The exception
   * is a player with nothing else on the table. Default on; `false` is the printed free-for-all.
   */
  wildsNeedAProperty?: boolean;
  /**
   * When a human is about to lose a property (Sly Deal, Forced Deal, Deal Breaker) the game pauses
   * and shows what is being taken, even if they hold no Just Say No. AI targets never pause.
   */
  confirmTakings?: boolean;
  /**
   * Printed rule (default): a Just Say No can be answered with another Just Say No, and so on –
   * "If that player has another Just Say No card, they can use it to cancel yours."
   * If false, a Just Say No is final and the player it was played against has to accept it.
   */
  justSayNoCanBeCountered?: boolean;
}

export const DEFAULT_RULES: RuleOptions = {
  forcedDealProtectsCompleteSets: true,
  anyColorRentTargetsOnePlayer: true,
  wildOnlySetsComplete: true,
  wildsNeedAProperty: true,
  confirmTakings: true,
  justSayNoCanBeCountered: true,
};

/* ----------------------------- Pending action state machine ----------------------------- */

/** One obligation produced by an action, resolved separately for each affected player. */
export type Claim =
  | { kind: "payment"; targetId: string; amount: number; reason: string }
  | { kind: "sly-deal"; targetId: string; cardId: string }
  | { kind: "forced-deal"; targetId: string; giveCardId: string; takeCardId: string }
  | { kind: "deal-breaker"; targetId: string; setId: string };

export interface JustSayNoPlay {
  playerId: string;
  cardId: string;
}

export interface PendingAction {
  id: string;
  actorId: string;
  /** Short description shown in the UI, e.g. "Sly Deal". */
  label: string;
  /** Cards committed to the action. They are discarded once the whole action has resolved. */
  cards: Card[];
  claims: Claim[];
  claimIndex: number;
  /**
   * response: `responderId` may play Just Say No or decline.
   * payment: the target of the current claim must choose cards to pay with.
   */
  step: "response" | "payment";
  responderId: string;
  chain: JustSayNoPlay[];
}

export interface TurnState {
  phase: TurnPhase;
  playsRemaining: number;
  cardsPlayed: number;
  turnNumber: number;
}

export type GameEventKind = "info" | "draw" | "bank" | "property" | "action" | "payment" | "cancel" | "turn" | "win";

export interface GameEvent {
  seq: number;
  turnNumber: number;
  playerId?: string;
  kind: GameEventKind;
  message: string;
}

export interface GameState {
  schemaVersion: number;
  id: string;
  status: "playing" | "finished";
  mode: GameMode;
  rules: RuleOptions;

  players: Player[];
  activePlayerIndex: number;

  drawPile: Card[];
  discardPile: Card[];

  turn: TurnState;
  pending: PendingAction | null;

  winnerId?: string;
  history: GameEvent[];

  /** Seeded RNG state (see utils/shuffle.ts). */
  rngState: number;
  /** Monotonic counter for ids of sets, events and pending actions. */
  idCounter: number;
}

export const STATE_SCHEMA_VERSION = 1;
export const HAND_LIMIT = 7;
export const PLAYS_PER_TURN = 3;

export interface PlayerConfig {
  name: string;
  type: PlayerType;
  difficulty?: Difficulty;
  avatar: string;
}

export interface GameConfig {
  mode: GameMode;
  players: PlayerConfig[];
  seed?: number;
  rules?: Partial<RuleOptions>;
}
