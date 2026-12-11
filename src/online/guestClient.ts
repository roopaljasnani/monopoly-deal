import type { Command } from "../game/types/command.types";
import type { GameState } from "../game/types/game.types";
import { PROTOCOL_VERSION, parseToGuest, type LobbyView, type ToHost } from "./protocol";
import { TransportError, type GuestTransport, type Link } from "./transport";

export type GuestStatus = "connecting" | "connected" | "reconnecting" | "left";

export interface GuestHandlers {
  onLobby(lobby: LobbyView, seatId: string): void;
  onState(game: GameState, playerId: string): void;
  onStatus(status: GuestStatus): void;
  /** A command was refused, or something else the player should be told about. */
  onError(message: string): void;
  /** The host turned us away (full, started, wrong version…). Final. */
  onRejected(reason: string): void;
  /** The room is gone: host closed it, we were removed, or we gave up reconnecting. Final. */
  onClosed(reason: string): void;
}

export interface GuestClientOptions {
  transport: GuestTransport;
  code: string;
  clientId: string;
  name: string;
  handlers: GuestHandlers;
  /** Heartbeat period; 0 disables heartbeat and the dead-link watchdog (tests). */
  pingMs?: number;
  /** Silence after which the link is considered dead and re-opened. */
  deadMs?: number;
  /** Delays between reconnect attempts (the last one repeats). */
  retryDelaysMs?: number[];
  maxReconnectAttempts?: number;
}

/** The guest's end of an online game: joins a room, relays commands, and quietly reconnects after drops. */
export class GuestClient {
  private link: Link | null = null;
  private status: GuestStatus = "connecting";
  private seatId: string | null = null;
  private attempt = 0;
  private final = false;
  private lastRx = Date.now();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly o: GuestClientOptions) {}

  get currentStatus() {
    return this.status;
  }

  /** First connection. Rejects with a TransportError if the room can't be reached. */
  async start(): Promise<void> {
    this.setStatus("connecting");
    await this.open();
  }

  send(cmd: Command): boolean {
    if (!this.link || this.status !== "connected") {
      this.o.handlers.onError("Not connected to the host right now – reconnecting…");
      return false;
    }
    this.tx({ t: "cmd", cmd });
    return true;
  }

  leave(): void {
    if (this.final) return;
    this.final = true;
    this.tx({ t: "bye" });
    this.stopHeartbeat();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const l = this.link;
    this.link = null;
    setTimeout(() => l?.close(), 100); // let the goodbye out before hanging up
    this.setStatus("left");
  }

  /* ---------------------------------------------------------------------------------------- */

  private async open(): Promise<void> {
    const link = await this.o.transport.connect(this.o.code);
    if (this.final) return link.close();
    this.link = link;
    this.lastRx = Date.now();
    link.onMessage((raw) => this.onMessage(link, raw));
    link.onClose(() => this.onLinkClosed(link));
    this.tx({ t: "hello", v: PROTOCOL_VERSION, clientId: this.o.clientId, name: this.o.name });
    this.startHeartbeat();
  }

  private onMessage(link: Link, raw: unknown): void {
    if (link !== this.link) return;
    this.lastRx = Date.now();
    const msg = parseToGuest(raw);
    if (!msg) return;
    const h = this.o.handlers;
    switch (msg.t) {
      case "welcome":
        this.seatId = msg.seatId;
        this.attempt = 0;
        this.setStatus("connected");
        return h.onLobby(msg.lobby, msg.seatId);
      case "lobby":
        return h.onLobby(msg.lobby, this.seatId ?? "");
      case "state":
        return h.onState(msg.game, msg.playerId);
      case "error":
        return h.onError(msg.message);
      case "reject":
        return this.finish(() => h.onRejected(msg.reason));
      case "closed":
        return this.finish(() => h.onClosed(msg.reason));
      case "pong":
        return;
    }
  }

  private finish(notify: () => void): void {
    if (this.final) return;
    this.final = true;
    this.teardown();
    this.setStatus("left");
    notify();
  }

  private onLinkClosed(link: Link): void {
    if (link !== this.link || this.final) return;
    this.link = null;
    this.stopHeartbeat();
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.final) return;
    const max = this.o.maxReconnectAttempts ?? 40;
    if (this.attempt >= max) {
      return this.finish(() => this.o.handlers.onClosed("Lost the connection to the host."));
    }
    this.setStatus("reconnecting");
    const delays = this.o.retryDelaysMs ?? [500, 1000, 2000, 3000, 5000];
    const delay = delays[Math.min(this.attempt, delays.length - 1)] ?? 2000;
    this.attempt += 1;
    this.retryTimer = setTimeout(async () => {
      if (this.final) return;
      try {
        await this.open();
      } catch (e) {
        if (e instanceof TransportError && e.kind === "unreachable" && this.attempt >= 3 && this.seatId === null) {
          return this.finish(() => this.o.handlers.onClosed("That room doesn't exist any more."));
        }
        this.scheduleReconnect();
      }
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    const every = this.o.pingMs ?? 10_000;
    if (every <= 0) return;
    const dead = this.o.deadMs ?? 30_000;
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastRx > dead) {
        this.link?.close();
        return;
      }
      this.tx({ t: "ping" });
    }, every);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private teardown(): void {
    this.stopHeartbeat();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const l = this.link;
    this.link = null;
    l?.close();
  }

  private tx(msg: ToHost): void {
    try {
      this.link?.send(msg);
    } catch {
      /* close handler takes care of it */
    }
  }

  private setStatus(s: GuestStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.o.handlers.onStatus(s);
  }
}
