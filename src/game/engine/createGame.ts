import { createDeck } from "../cards/deckFactory";
import {
  DEFAULT_RULES,
  PLAYS_PER_TURN,
  STATE_SCHEMA_VERSION,
  type GameConfig,
  type GameState,
  type Player,
} from "../types/game.types";
import { randomSeed, shuffle } from "../../utils/shuffle";
import { GameRuleError } from "./errors";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const INITIAL_HAND_SIZE = 5;

export function createGame(config: GameConfig): GameState {
  const count = config.players.length;
  if (count < MIN_PLAYERS || count > MAX_PLAYERS) {
    throw new GameRuleError(`A game needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  }
  const names = new Set<string>();
  for (const p of config.players) {
    const name = p.name.trim();
    if (!name) throw new GameRuleError("Player names cannot be empty");
    if (names.has(name.toLowerCase())) throw new GameRuleError(`Duplicate player name: ${name}`);
    names.add(name.toLowerCase());
  }

  const seed = config.seed ?? randomSeed();
  const shuffled = shuffle(createDeck(), seed);
  const drawPile = shuffled.items;

  const players: Player[] = config.players.map((p, i) => ({
    id: `p${i + 1}`,
    name: p.name.trim(),
    type: p.type,
    ...(p.difficulty ? { difficulty: p.difficulty } : {}),
    avatar: p.avatar,
    hand: [],
    bank: [],
    properties: [],
  }));

  // Deal one card at a time, round-robin, like a real table.
  for (let round = 0; round < INITIAL_HAND_SIZE; round++) {
    for (const player of players) {
      const card = drawPile.shift();
      if (card) player.hand.push(card);
    }
  }

  const state: GameState = {
    schemaVersion: STATE_SCHEMA_VERSION,
    id: `game-${seed.toString(36)}-${Date.now().toString(36)}`,
    status: "playing",
    mode: config.mode,
    rules: { ...DEFAULT_RULES, ...config.rules },
    players,
    activePlayerIndex: 0,
    drawPile,
    discardPile: [],
    turn: { phase: "draw", playsRemaining: PLAYS_PER_TURN, cardsPlayed: 0, turnNumber: 1 },
    pending: null,
    history: [],
    rngState: shuffled.rngState,
    idCounter: 0,
  };
  state.history.push({
    seq: 1,
    turnNumber: 1,
    kind: "info",
    message: `Game started. ${players[0]!.name} goes first.`,
  });
  state.idCounter = 1;
  return state;
}
