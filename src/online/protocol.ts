import type { Command } from "../game/types/command.types";
import type { Difficulty, GameState } from "../game/types/game.types";

/**
 * Wire format between the host (who runs the game) and the guests. Everything is plain JSON so it
 * can travel over any transport. Bump PROTOCOL_VERSION on incompatible changes: a guest on an older
 * page is then told to refresh instead of silently misbehaving.
 */
export const PROTOCOL_VERSION = 1;
export const MAX_ROOM_PLAYERS = 5;

export type SeatKind = "host" | "guest" | "ai";

export interface LobbySeat {
  /** Stable id: "host", a guest's clientId, or "ai-N". */
  id: string;
  kind: SeatKind;
  name: string;
  avatar: string;
  connected: boolean;
  difficulty?: Difficulty;
}

export interface LobbyView {
  code: string;
  seats: LobbySeat[];
  started: boolean;
  max: number;
}

export type ToHost =
  { t: "hello"; v: number; clientId: string; name: string } | { t: "cmd"; cmd: Command } | { t: "ping" } | { t: "bye" };

export type ToGuest =
  | { t: "welcome"; lobby: LobbyView; seatId: string }
  | { t: "lobby"; lobby: LobbyView }
  | { t: "state"; game: GameState; playerId: string }
  | { t: "error"; message: string }
  | { t: "reject"; reason: string }
  | { t: "closed"; reason: string }
  | { t: "pong" };

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === "string";

/** Validates an untrusted message from a guest. Anything malformed is dropped (returns null). */
export function parseToHost(raw: unknown): ToHost | null {
  if (!isObj(raw)) return null;
  switch (raw.t) {
    case "hello":
      return typeof raw.v === "number" &&
        isStr(raw.clientId) &&
        raw.clientId.length > 0 &&
        raw.clientId.length <= 64 &&
        isStr(raw.name)
        ? { t: "hello", v: raw.v, clientId: raw.clientId, name: raw.name }
        : null;
    case "cmd":
      return isObj(raw.cmd) && isStr(raw.cmd.type) && isStr(raw.cmd.playerId)
        ? { t: "cmd", cmd: raw.cmd as unknown as Command }
        : null;
    case "ping":
      return { t: "ping" };
    case "bye":
      return { t: "bye" };
    default:
      return null;
  }
}

/** Validates a message from the host. */
export function parseToGuest(raw: unknown): ToGuest | null {
  if (!isObj(raw)) return null;
  switch (raw.t) {
    case "welcome":
      return isObj(raw.lobby) && isStr(raw.seatId)
        ? { t: "welcome", lobby: raw.lobby as unknown as LobbyView, seatId: raw.seatId }
        : null;
    case "lobby":
      return isObj(raw.lobby) ? { t: "lobby", lobby: raw.lobby as unknown as LobbyView } : null;
    case "state":
      return isObj(raw.game) && isStr(raw.playerId)
        ? { t: "state", game: raw.game as unknown as GameState, playerId: raw.playerId }
        : null;
    case "error":
      return isStr(raw.message) ? { t: "error", message: raw.message } : null;
    case "reject":
      return isStr(raw.reason) ? { t: "reject", reason: raw.reason } : null;
    case "closed":
      return isStr(raw.reason) ? { t: "closed", reason: raw.reason } : null;
    case "pong":
      return { t: "pong" };
    default:
      return null;
  }
}
