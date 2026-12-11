import { create } from "zustand";
import type { Command } from "../game/types/command.types";
import type { Difficulty } from "../game/types/game.types";
import { clearGame } from "../store/persistence";
import { clearSession, clientId, loadSession, saveSession } from "./session";
import { gameHooks, useGameStore } from "../store/gameStore";
import { generateRoomCode, normalizeCode, isValidCode } from "./code";
import { GuestClient } from "./guestClient";
import { HostRoom, type HostGameAccess } from "./hostRoom";
import { createRelayGuest, createRelayHost } from "./relayTransport";
import type { LobbyView } from "./protocol";
import { TransportError, type GuestTransport, type HostTransport } from "./transport";

/* -------------------------------------------------- the store -------------------------------------------------- */

export type OnlinePhase = "idle" | "lobby" | "playing" | "closed";
export type OnlineConnection = "ok" | "connecting" | "reconnecting";

interface OnlineStore {
  role: "host" | "guest" | null;
  phase: OnlinePhase;
  connection: OnlineConnection;
  code: string | null;
  lobby: LobbyView | null;
  seatId: string | null;
  /** Shown on the online screens (join failures, "room closed", …). */
  error: string | null;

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

let room: HostRoom | null = null;
let client: GuestClient | null = null;
let resuming = false;

/** Swappable so the tests (and a future relay) don't touch the network. */
export const transports: { host: () => HostTransport; guest: () => GuestTransport } = {
  host: createRelayHost,
  guest: createRelayGuest,
};

const hostAccess: HostGameAccess = {
  getGame: () => useGameStore.getState().game,
  applyRemote: (cmd: Command) => useGameStore.getState().applyRemote(cmd),
  subscribe: (cb) => useGameStore.subscribe((s, prev) => s.game !== prev.game && cb()),
  start: (config) => {
    useGameStore.getState().startGame(config);
    useGameStore.setState({ localPlayerId: "p1", readyPlayerId: "p1", remote: null });
  },
  convertToAI: (playerId) => useGameStore.getState().convertToAI(playerId),
};

const messageFor = (e: unknown): string => (e instanceof TransportError ? e.message : "Couldn't connect. Check your internet and try again.");

export const useOnlineStore = create<OnlineStore>((set, get) => {
  const idle = { role: null, phase: "idle", connection: "ok", code: null, lobby: null, seatId: null } as const;

  const teardown = () => {
    room?.close();
    room = null;
    client?.leave();
    client = null;
  };

  const persistHost = (code: string, name: string) => {
    if (room) saveSession({ role: "host", code, name, seatMap: room.seatMap() });
  };

  async function openRoom(name: string, code: string | null, restore: boolean): Promise<boolean> {
    const session = loadSession();
    const game = useGameStore.getState().game;
    for (let attempt = 0; attempt < (restore ? 8 : 6); attempt++) {
      const useCode = code ?? generateRoomCode();
      const r = new HostRoom({
        code: useCode,
        hostName: name,
        transport: transports.host(),
        access: hostAccess,
        ...(restore && game ? { restore: { playerIdByClient: session?.seatMap ?? {} } } : {}),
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
        set({ ...idle, error: messageFor(e) });
        return false;
      }
      room = r;
      saveSession({ role: "host", code: useCode, name, ...(restore && session?.seatMap ? { seatMap: session.seatMap } : {}) });
      set({ role: "host", phase: restore ? "playing" : "lobby", connection: "ok", code: useCode, lobby: r.lobby(), seatId: "host", error: null });
      if (restore) useGameStore.setState({ localPlayerId: "p1", readyPlayerId: "p1", remote: null });
      return true;
    }
    set({ ...idle, error: restore ? "Couldn't reopen your room – try again in a moment." : "Couldn't get a free room code – try again." });
    return false;
  }

  return {
    ...idle,
    error: null,

    host: async (name) => {
      teardown();
      set({ ...idle, connection: "connecting", error: null, role: "host" });
      return openRoom(name.trim() || "Host", null, false);
    },

    join: async (rawCode, name) => {
      teardown();
      const code = normalizeCode(rawCode);
      if (!isValidCode(code)) {
        set({ error: "Enter the 5-letter room code." });
        return false;
      }
      set({ ...idle, role: "guest", connection: "connecting", code, error: null });
      // A guest never owns a saved game: forget any older local/host game so it can't resurface after a reload.
      clearGame();
      let settle: (ok: boolean) => void = () => {};
      const reply = new Promise<boolean>((res) => (settle = res));
      const c: GuestClient = new GuestClient({
        transport: transports.guest(),
        code,
        clientId: clientId(),
        name: name.trim() || "Guest",
        handlers: {
          onLobby: (lobby, seatId) => {
            set({ lobby, seatId, connection: "ok", phase: get().phase === "playing" ? "playing" : "lobby" });
            settle(true);
          },
          onState: (game, playerId) => {
            useGameStore.getState().setGuestView(game, playerId, (cmd) => client?.send(cmd) ?? false);
            set({ phase: "playing", connection: "ok" });
          },
          onStatus: (s) => {
            if (s === "reconnecting") set({ connection: "reconnecting" });
            else if (s === "connected") set({ connection: "ok" });
          },
          onError: (message) => {
            useGameStore.setState({ lastError: message });
            if (get().phase !== "playing") set({ error: message });
          },
          onRejected: (reason) => {
            client = null;
            clearSession();
            set({ ...idle, error: reason });
            settle(false);
          },
          onClosed: (reason) => {
            client = null;
            clearSession();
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
        set({ ...idle, error: messageFor(e) });
        return false;
      }
      const timeout = new Promise<boolean>((res) => setTimeout(() => res(false), 12_000));
      const ok = await Promise.race([reply, timeout]);
      if (!ok) {
        if (get().role === "guest" && !get().error) set({ ...idle, error: "The host didn't respond." });
        if (client === c) {
          c.leave();
          client = null;
        }
        return false;
      }
      saveSession({ role: "guest", code, name: name.trim() || "Guest" });
      return true;
    },

    resume: async () => {
      if (resuming || get().role) return get().role !== null;
      const s = loadSession();
      if (!s) return false;
      resuming = true;
      try {
        if (s.role === "guest") return await get().join(s.code, s.name);
        const g = useGameStore.getState().game;
        if (!g || g.mode !== "online" || g.status !== "playing") {
          clearSession();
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
      clearSession();
      set({ ...idle, error: null });
      if (useGameStore.getState().game?.mode === "online") {
        clearGame();
        useGameStore.setState({ game: null, remote: null, localPlayerId: null, readyPlayerId: null, lastError: null });
      }
    },

    clearError: () => set({ error: null }),
  };
});

// Abandoning an online game (Home, Settings, game-over "Return Home") also leaves its room.
gameHooks.onAbandon = () => {
  if (useOnlineStore.getState().role) useOnlineStore.getState().leave();
};
