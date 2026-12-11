import { create } from "zustand";
import type { Command } from "../game/types/command.types";
import type { Difficulty } from "../game/types/game.types";
import { gameHooks, useGameStore, type GameStoreApi } from "../store/gameStore";
import { clearGame } from "../store/persistence";
import { CODE_LENGTH, generateRoomCode, isValidCode, normalizeCode } from "./code";
import { GuestClient } from "./guestClient";
import { HostRoom, type HostGameAccess } from "./hostRoom";
import type { LobbyView } from "./protocol";
import { createRelayGuest, createRelayHost } from "./relayTransport";
import { clearSession, clientId, loadSession, saveSession, type StoredSession } from "./session";
import { TransportError, type GuestTransport, type HostTransport } from "./transport";

export type OnlinePhase = "idle" | "lobby" | "playing" | "closed";
export type OnlineConnection = "ok" | "connecting" | "reconnecting";

export interface OnlineState {
  role: "host" | "guest" | null;
  phase: OnlinePhase;
  connection: OnlineConnection;
  code: string | null;
  lobby: LobbyView | null;
  seatId: string | null;
  /** Shown on the online screens (join failures, "room closed", …). */
  error: string | null;
}

export interface OnlineActions {
  host: (name: string) => Promise<boolean>;
  join: (code: string, name: string) => Promise<boolean>;
  /** Re-enter a game after a reload (guest: rejoin the room; host: reopen it with the saved game). */
  resume: () => Promise<boolean>;
  startGame: () => string | null;
  addComputer: (difficulty?: Difficulty) => void;
  removeSeat: (seatId: string) => void;
  convertToComputer: (seatId: string) => void;
  playAgain: () => void;
  leave: () => void;
  clearError: () => void;
}

export type OnlineStore = OnlineState & OnlineActions;

/** Everything the online layer touches outside itself, so a session can be built (and tested) in isolation. */
export interface OnlineDeps {
  transports: { host: () => HostTransport; guest: () => GuestTransport };
  /** The game store this session drives (the host owns the real game; a guest mirrors the host's view). */
  games: GameStoreApi;
  session: {
    load: () => StoredSession | null;
    save: (s: StoredSession) => void;
    clear: () => void;
    clientId: () => string;
  };
  /** Forget the locally saved game (used when a device joins someone else's room). */
  clearSavedGame: () => void;
}

const messageFor = (e: unknown): string =>
  e instanceof TransportError ? e.message : "Couldn't connect. Check your internet and try again.";

const IDLE: OnlineState = {
  role: null,
  phase: "idle",
  connection: "ok",
  code: null,
  lobby: null,
  seatId: null,
  error: null,
};

/**
 * One online session = one zustand store plus the room/client objects it owns. Nothing here is module
 * level, so tests (or a future multi-room UI) can create as many independent sessions as they like.
 */
export function createOnlineStore(deps: OnlineDeps) {
  const { games, session } = deps;
  let room: HostRoom | null = null;
  let client: GuestClient | null = null;
  let resuming = false;

  const hostAccess: HostGameAccess = {
    getGame: () => games.getState().game,
    applyRemote: (cmd: Command) => games.getState().applyRemote(cmd),
    subscribe: (cb) => games.subscribe((s, prev) => s.game !== prev.game && cb()),
    start: (config) => {
      games.getState().startGame(config);
      games.setState({ localPlayerId: "p1", readyPlayerId: "p1", remote: null });
    },
    convertToAI: (playerId) => games.getState().convertToAI(playerId),
  };

  const store = create<OnlineStore>((set, get) => {
    const teardown = () => {
      room?.close();
      room = null;
      client?.leave();
      client = null;
    };

    const persistHost = (code: string, name: string) => {
      if (room) session.save({ role: "host", code, name, seatMap: room.seatMap() });
    };

    async function openRoom(name: string, code: string | null, restore: boolean): Promise<boolean> {
      const saved = session.load();
      const game = games.getState().game;
      for (let attempt = 0; attempt < (restore ? 8 : 6); attempt++) {
        const useCode = code ?? generateRoomCode();
        const r = new HostRoom({
          code: useCode,
          hostName: name,
          transport: deps.transports.host(),
          access: hostAccess,
          ...(restore && game ? { restore: { playerIdByClient: saved?.seatMap ?? {} } } : {}),
          onChange: () => {
            const cur = room;
            if (!cur) return;
            set({ lobby: cur.lobby() });
            if (cur.hasStarted) persistHost(cur.code, name);
          },
        });
        try {
          await r.open();
        } catch (e) {
          r.close();
          if (e instanceof TransportError && e.kind === "taken") {
            // a fresh room: pick another code. A resumed one: our old registration is still expiring – wait for it.
            if (restore) await new Promise((res) => setTimeout(res, 2000));
            continue;
          }
          set({ ...IDLE, error: messageFor(e) });
          return false;
        }
        room = r;
        session.save({
          role: "host",
          code: useCode,
          name,
          ...(restore && saved?.seatMap ? { seatMap: saved.seatMap } : {}),
        });
        set({
          role: "host",
          phase: restore ? "playing" : "lobby",
          connection: "ok",
          code: useCode,
          lobby: r.lobby(),
          seatId: "host",
          error: null,
        });
        if (restore) games.setState({ localPlayerId: "p1", readyPlayerId: "p1", remote: null });
        return true;
      }
      set({
        ...IDLE,
        error: restore
          ? "Couldn't reopen your room – try again in a moment."
          : "Couldn't get a free room code – try again.",
      });
      return false;
    }

    return {
      ...IDLE,

      host: async (name) => {
        teardown();
        set({ ...IDLE, connection: "connecting", role: "host" });
        return openRoom(name.trim() || "Host", null, false);
      },

      join: async (rawCode, name) => {
        teardown();
        const code = normalizeCode(rawCode);
        if (!isValidCode(code)) {
          set({ error: `Enter the ${CODE_LENGTH}-letter room code.` });
          return false;
        }
        set({ ...IDLE, role: "guest", connection: "connecting", code });
        // A guest never owns a saved game: forget any older local/host game so it can't resurface after a reload.
        deps.clearSavedGame();
        let settle: (ok: boolean) => void = () => {};
        const reply = new Promise<boolean>((res) => (settle = res));
        const c: GuestClient = new GuestClient({
          transport: deps.transports.guest(),
          code,
          clientId: session.clientId(),
          name: name.trim() || "Guest",
          handlers: {
            onLobby: (lobby, seatId) => {
              set({ lobby, seatId, connection: "ok", phase: get().phase === "playing" ? "playing" : "lobby" });
              settle(true);
            },
            onState: (game, playerId) => {
              games.getState().setGuestView(game, playerId, (cmd) => client?.send(cmd) ?? false);
              set({ phase: "playing", connection: "ok" });
            },
            onStatus: (s) => {
              if (s === "reconnecting") set({ connection: "reconnecting" });
              else if (s === "connected") set({ connection: "ok" });
            },
            onError: (message) => {
              games.setState({ lastError: message });
              if (get().phase !== "playing") set({ error: message });
            },
            onRejected: (reason) => {
              client = null;
              session.clear();
              set({ ...IDLE, error: reason });
              settle(false);
            },
            onClosed: (reason) => {
              client = null;
              session.clear();
              set({ phase: "closed", connection: "ok", error: reason });
              settle(false);
            },
          },
        });
        client = c;
        try {
          await c.start();
        } catch (e) {
          client = null;
          set({ ...IDLE, error: messageFor(e) });
          return false;
        }
        const timeout = new Promise<boolean>((res) => setTimeout(() => res(false), 12_000));
        const ok = await Promise.race([reply, timeout]);
        if (!ok) {
          if (get().role === "guest" && !get().error) set({ ...IDLE, error: "The host didn't respond." });
          if (client === c) {
            c.leave();
            client = null;
          }
          return false;
        }
        session.save({ role: "guest", code, name: name.trim() || "Guest" });
        return true;
      },

      resume: async () => {
        if (resuming || get().role) return get().role !== null;
        const s = session.load();
        if (!s) return false;
        resuming = true;
        try {
          if (s.role === "guest") return await get().join(s.code, s.name);
          const g = games.getState().game;
          if (!g || g.mode !== "online" || g.status !== "playing") {
            session.clear();
            return false;
          }
          return await openRoom(s.name, s.code, true);
        } finally {
          resuming = false;
        }
      },

      startGame: () => {
        if (!room) return "No room open.";
        const err = room.startGame();
        if (!err) {
          persistHost(room.code, room.lobby().seats.find((x) => x.id === "host")?.name ?? "Host");
          set({ phase: "playing", lobby: room.lobby() });
        }
        return err;
      },

      addComputer: (d = "medium") => void room?.addComputer(d),
      removeSeat: (id) => room?.removeSeat(id),
      convertToComputer: (id) => room?.convertToComputer(id),
      playAgain: () => room?.restart(),

      leave: () => {
        teardown();
        session.clear();
        set({ ...IDLE });
        if (games.getState().game?.mode === "online") {
          deps.clearSavedGame();
          games.setState({ game: null, remote: null, localPlayerId: null, readyPlayerId: null, lastError: null });
        }
      },

      clearError: () => set({ error: null }),
    };
  });

  return store;
}

/* -------------------------------------------------- the app's session -------------------------------------------------- */

/** Swappable so the tests (and a future relay) don't touch the network. */
export const transports: OnlineDeps["transports"] = { host: createRelayHost, guest: createRelayGuest };

export const useOnlineStore = createOnlineStore({
  transports,
  games: useGameStore,
  session: { load: loadSession, save: saveSession, clear: clearSession, clientId },
  clearSavedGame: clearGame,
});

// An online game is only resumable on the device that hosts it (guests never save one).
{
  const { game } = useGameStore.getState();
  if (game?.mode === "online" && loadSession()?.role !== "host") {
    clearGame();
    useGameStore.setState({ game: null, localPlayerId: null });
  }
}

// Abandoning an online game (Home, Settings, game-over "Return Home") also leaves its room.
gameHooks.onAbandon = () => {
  if (useOnlineStore.getState().role) useOnlineStore.getState().leave();
};
