import { PLAYABLE_DECK_SIZE } from "../game/cards/cardDefinitions";
import { STATE_SCHEMA_VERSION, type GameState } from "../game/types/game.types";
import { storageKey } from "./storageKey";

const GAME_KEY = storageKey("game");
const SETTINGS_KEY = storageKey("settings");

interface SavedGame {
  version: number;
  savedAt: number;
  game: GameState;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // e.g. blocked by privacy settings
  }
}

/** Structural + integrity check so corrupt or outdated saves are discarded instead of crashing the app. */
export function isValidGameState(g: unknown): g is GameState {
  if (!g || typeof g !== "object") return false;
  const s = g as Partial<GameState>;
  if (s.schemaVersion !== STATE_SCHEMA_VERSION) return false;
  if (s.status !== "playing" && s.status !== "finished") return false;
  if (s.mode !== "computer" && s.mode !== "pass-and-play" && s.mode !== "online") return false;
  if (!Array.isArray(s.players) || s.players.length < 2 || s.players.length > 5) return false;
  if (!Array.isArray(s.drawPile) || !Array.isArray(s.discardPile) || !Array.isArray(s.history)) return false;
  if (typeof s.activePlayerIndex !== "number" || !s.players[s.activePlayerIndex]) return false;
  if (!s.turn || typeof s.turn.playsRemaining !== "number") return false;
  const ids = new Set<string>();
  let count = 0;
  const addAll = (cards: unknown): boolean => {
    if (!Array.isArray(cards)) return false;
    for (const c of cards) {
      if (!c || typeof (c as { id?: unknown }).id !== "string") return false;
      ids.add((c as { id: string }).id);
      count++;
    }
    return true;
  };
  if (!addAll(s.drawPile) || !addAll(s.discardPile)) return false;
  if (s.pending && !addAll(s.pending.cards)) return false;
  for (const p of s.players) {
    if (!p || typeof p.id !== "string" || typeof p.name !== "string") return false;
    if (!addAll(p.hand) || !addAll(p.bank) || !Array.isArray(p.properties)) return false;
    for (const set of p.properties) {
      if (!set || !addAll(set.cards)) return false;
      if (set.house && !addAll([set.house])) return false;
      if (set.hotel && !addAll([set.hotel])) return false;
    }
  }
  return count === PLAYABLE_DECK_SIZE && ids.size === PLAYABLE_DECK_SIZE;
}

export function saveGame(game: GameState): void {
  const store = storage();
  if (!store) return;
  try {
    const payload: SavedGame = { version: STATE_SCHEMA_VERSION, savedAt: Date.now(), game };
    store.setItem(GAME_KEY, JSON.stringify(payload));
  } catch {
    /* quota exceeded or similar – the game keeps working from memory */
  }
}

/**
 * Upgrades a saved game one schema version at a time. When the state shape changes, bump
 * STATE_SCHEMA_VERSION and add an entry here keyed by the version it upgrades FROM, e.g.
 *   1: (g) => ({ ...g, newField: defaultValue, schemaVersion: 2 })
 * so players keep their running games instead of losing them.
 */
export type Migration = (game: Record<string, unknown>) => Record<string, unknown>;
export const MIGRATIONS: Record<number, Migration> = {};

/** Returns the game upgraded to the current schema, or null if it can't be (too new, or no path). */
export function migrateGame(
  game: unknown,
  fromVersion: number,
  table: Record<number, Migration> = MIGRATIONS,
  target: number = STATE_SCHEMA_VERSION,
): unknown {
  if (!game || typeof game !== "object" || !Number.isInteger(fromVersion) || fromVersion > target) return null;
  let current = game as Record<string, unknown>;
  for (let v = fromVersion; v < target; v++) {
    const step = table[v];
    if (!step) return null;
    current = step(current);
  }
  return current;
}

export function loadGame(): GameState | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(GAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGame>;
    const upgraded = migrateGame(parsed.game, parsed.version ?? Number.NaN);
    if (!isValidGameState(upgraded)) {
      store.removeItem(GAME_KEY);
      return null;
    }
    // Saves from the short period when a Just Say No was final carry that rule; the printed rule
    // (a No can be answered with another No) is the only one offered now.
    upgraded.rules = { ...upgraded.rules, justSayNoCanBeCountered: true };
    return upgraded;
  } catch {
    store.removeItem(GAME_KEY);
    return null;
  }
}

export function clearGame(): void {
  storage()?.removeItem(GAME_KEY);
}

export function loadJSON<T>(key: "settings", fallback: T): T {
  const store = storage();
  if (!store) return fallback;
  try {
    const raw = store.getItem(key === "settings" ? SETTINGS_KEY : key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<T>) } : fallback;
  } catch {
    return fallback;
  }
}

export function saveSettingsJSON(value: unknown): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}
