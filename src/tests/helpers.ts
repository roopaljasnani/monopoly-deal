import { createDeck } from "../game/cards/deckFactory";
import { createGame } from "../game/engine/createGame";
import { applyCommand } from "../game/engine/gameReducer";
import type { Card, PropertyColor } from "../game/types/card.types";
import type { Command } from "../game/types/command.types";
import type { GameState, PropertySet } from "../game/types/game.types";

export interface SetSpec {
  color: PropertyColor;
  cards: string[];
  house?: string;
  hotel?: string;
}

export interface ScenarioSpec {
  players?: number;
  /** Card specs are definition ids (e.g. "action-sly-deal") or exact card ids ("action-sly-deal#2"). */
  hands?: Record<string, string[]>;
  bank?: Record<string, string[]>;
  sets?: Record<string, SetSpec[]>;
  discard?: string[];
  phase?: "draw" | "play";
  active?: number;
  seed?: number;
  /** Engine tests resolve takings instantly by default; set true to test the confirmation pause. */
  confirmTakings?: boolean;
  /** Engine tests allow Just Say No chains by default; set false for the final-No default rule. */
  counterable?: boolean;
  /** Engine tests let Wilds stand alone by default; set true for the "Wilds need a property" rule. */
  wildsNeedAProperty?: boolean;
}

/** Builds a deterministic mid-game position by pulling the named cards out of a fresh deck. */
export function scenario(spec: ScenarioSpec = {}): GameState {
  const n = spec.players ?? 2;
  const state = createGame({
    mode: "pass-and-play",
    seed: spec.seed ?? 42,
    rules: {
      confirmTakings: spec.confirmTakings ?? false,
      justSayNoCanBeCountered: spec.counterable ?? true,
      wildsNeedAProperty: spec.wildsNeedAProperty ?? false,
    },
    players: Array.from({ length: n }, (_, i) => ({
      name: `Player ${i + 1}`,
      type: "human" as const,
      avatar: "red",
    })),
  });
  const pool: Card[] = createDeck();
  const take = (ref: string): Card => {
    const i = pool.findIndex((c) => c.id === ref || c.definitionId === ref);
    if (i < 0) throw new Error(`Scenario card not available: ${ref}`);
    return pool.splice(i, 1)[0]!;
  };
  state.discardPile = [];
  state.history = [];
  state.activePlayerIndex = spec.active ?? 0;
  for (const p of state.players) {
    p.hand = (spec.hands?.[p.id] ?? []).map(take);
    p.bank = (spec.bank?.[p.id] ?? []).map(take);
    p.properties = (spec.sets?.[p.id] ?? []).map((s, i): PropertySet => ({
      id: `${p.id}-s${i + 1}`,
      color: s.color,
      cards: s.cards.map(take),
      ...(s.house ? { house: take(s.house) } : {}),
      ...(s.hotel ? { hotel: take(s.hotel) } : {}),
    }));
  }
  state.discardPile = (spec.discard ?? []).map(take);
  state.drawPile = pool;
  state.turn.phase = spec.phase ?? "play";
  state.idCounter = 1000;
  return state;
}

export function run(state: GameState, ...cmds: Command[]): GameState {
  return cmds.reduce((s, c) => applyCommand(s, c), state);
}

export function cardId(state: GameState, playerId: string, ref: string): string {
  const p = state.players.find((x) => x.id === playerId)!;
  const all: Card[] = [
    ...p.hand,
    ...p.bank,
    ...p.properties.flatMap((s) => [...s.cards, ...(s.house ? [s.house] : []), ...(s.hotel ? [s.hotel] : [])]),
  ];
  const c = all.find((x) => x.id === ref || x.definitionId === ref);
  if (!c) throw new Error(`Player ${playerId} has no ${ref}`);
  return c.id;
}

export function allCards(state: GameState): Card[] {
  return [
    ...state.drawPile,
    ...state.discardPile,
    ...(state.pending?.cards ?? []),
    ...state.players.flatMap((p) => [
      ...p.hand,
      ...p.bank,
      ...p.properties.flatMap((s) => [...s.cards, ...(s.house ? [s.house] : []), ...(s.hotel ? [s.hotel] : [])]),
    ]),
  ];
}

export function bankValue(state: GameState, playerId: string): number {
  return state.players.find((p) => p.id === playerId)!.bank.reduce((a, c) => a + c.value, 0);
}
