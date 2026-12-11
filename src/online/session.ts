import { storageKey } from "../store/storageKey";
import { newClientId } from "./code";

/** What a device remembers about its online game, so a reload can pick up where it left off. */
const SESSION_KEY = storageKey("online");
const CLIENT_KEY = storageKey("client-id");

export interface StoredSession {
  role: "host" | "guest";
  code: string;
  name: string;
  /** Host only: which seat plays which player (needed to resume a running game after a reload). */
  seatMap?: Record<string, string>;
}

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function loadSession(): StoredSession | null {
  try {
    const raw = storage()?.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<StoredSession>;
    if ((s.role !== "host" && s.role !== "guest") || typeof s.code !== "string" || typeof s.name !== "string")
      return null;
    return { role: s.role, code: s.code, name: s.name, ...(s.seatMap ? { seatMap: s.seatMap } : {}) };
  } catch {
    return null;
  }
}

export function saveSession(s: StoredSession): void {
  try {
    storage()?.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. – online play still works, it just can't be resumed */
  }
}

export function clearSession(): void {
  try {
    storage()?.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

let memoryClientId: string | null = null;
export function clientId(): string {
  const s = storage();
  try {
    let id = s?.getItem(CLIENT_KEY) ?? null;
    if (!id) {
      id = newClientId();
      s?.setItem(CLIENT_KEY, id);
    }
    return id;
  } catch {
    return (memoryClientId ??= newClientId());
  }
}
