import { create } from "zustand";
import { createGame } from "../game/engine/createGame";
import { tryApplyCommand } from "../game/engine/gameReducer";
import { getDecisionMakerId } from "../game/engine/selectors";
import type { Command } from "../game/types/command.types";
import type { GameConfig, GameState } from "../game/types/game.types";
import { clearGame, loadGame, saveGame } from "./persistence";

interface GameStore {
  game: GameState | null;
  /**
   * Pass & Play privacy gate: the player who has confirmed "I'm Ready". Hands are only revealed
   * when this matches whoever must act. Deliberately NOT persisted, so a reload shows the gate.
   */
  readyPlayerId: string | null;
  lastError: string | null;
  /** Bumps whenever a command succeeds (drives sound / animation hooks). */
  version: number;
  /** Online games: which seat this device plays (always the viewer – no pass-the-device screen). */
  localPlayerId: string | null;
  /** Online guests only: commands go to the host, which owns the real game. Returns false if not sent. */
  remote: ((cmd: Command) => boolean) | null;

  startGame: (config: GameConfig) => void;
  dispatch: (cmd: Command) => boolean;
  confirmReady: (playerId: string) => void;
  abandonGame: () => void;
  clearError: () => void;
  hasSavedGame: () => boolean;
  /** Host: apply a command that arrived from a guest. Returns an error message, or null on success. */
  applyRemote: (cmd: Command) => string | null;
  /** Host: let the computer take over a seat (e.g. a player who left). */
  convertToAI: (playerId: string) => void;
  /** Guest: show the host's latest view of the game. Never persisted. */
  setGuestView: (game: GameState, playerId: string, send: (cmd: Command) => boolean) => void;
}

/** Set by the online layer so leaving/abandoning a game also leaves its room (avoids a circular import). */
export const gameHooks: { onAbandon: () => void } = { onAbandon: () => {} };

/** A game store. The app uses one shared instance (below); tests and tools can build isolated ones. */
export function createGameStore(initialGame: GameState | null, onAbandon: () => void = () => {}) {
  return create<GameStore>((set, get) => ({
    game: initialGame,
    readyPlayerId: null,
    lastError: null,
    version: 0,
    // A saved online game is always the host's (guests never persist), and the host is seat p1.
    localPlayerId: initialGame?.mode === "online" ? "p1" : null,
    remote: null,

    startGame: (config) => {
      const game = createGame(config);
      saveGame(game);
      // Drop any leftover online seat. A guest's relay would otherwise swallow this local game's moves.
      // The host puts its own seat back immediately after calling this.
      set({
        game,
        readyPlayerId: null,
        lastError: null,
        localPlayerId: null,
        remote: null,
        version: get().version + 1,
      });
    },

    dispatch: (cmd) => {
      const { game, remote } = get();
      if (!game) return false;
      if (remote) return remote(cmd); // online guest: the host decides, we just relay
      const result = tryApplyCommand(game, cmd);
      if (!result.ok) {
        set({ lastError: result.error });
        return false;
      }
      saveGame(result.state);
      set({ game: result.state, lastError: null, version: get().version + 1 });
      return true;
    },

    confirmReady: (playerId) => set({ readyPlayerId: playerId }),

    abandonGame: () => {
      onAbandon();
      clearGame();
      set({ game: null, readyPlayerId: null, lastError: null, localPlayerId: null, remote: null });
    },

    applyRemote: (cmd) => {
      const { game } = get();
      if (!game) return "There is no game running.";
      try {
        const result = tryApplyCommand(game, cmd);
        if (!result.ok) return result.error;
        saveGame(result.state);
        set({ game: result.state, version: get().version + 1 });
        return null;
      } catch {
        return "That move wasn't understood.";
      }
    },

    convertToAI: (playerId) => {
      const { game } = get();
      if (!game) return;
      const next: GameState = {
        ...game,
        players: game.players.map((p) =>
          p.id === playerId ? { ...p, type: "ai" as const, difficulty: "medium" as const } : p,
        ),
      };
      saveGame(next);
      set({ game: next, version: get().version + 1 });
    },

    setGuestView: (game, playerId, send) =>
      set({
        game,
        localPlayerId: playerId,
        remote: send,
        readyPlayerId: playerId,
        lastError: null,
        version: get().version + 1,
      }),

    clearError: () => set({ lastError: null }),

    hasSavedGame: () => get().game?.status === "playing",
  }));
}

export type GameStoreApi = ReturnType<typeof createGameStore>;

export const useGameStore: GameStoreApi = createGameStore(loadGame(), () => gameHooks.onAbandon());

/** Who is allowed to see a hand on this device right now? (null => show the privacy screen) */
export function getViewerId(
  game: GameState,
  readyPlayerId: string | null,
  localPlayerId: string | null = null,
): string | null {
  if (game.mode === "online") return localPlayerId; // every device is its own seat
  if (game.mode === "computer") {
    return game.players.find((p) => p.type === "human")?.id ?? null;
  }
  const dm = getDecisionMakerId(game);
  if (!dm) return readyPlayerId; // game over: nobody's hand matters
  return readyPlayerId === dm ? dm : null;
}
