import { redactForPlayer } from "../game/engine/view";
import type { Command } from "../game/types/command.types";
import type { Difficulty, GameConfig, GameState, PlayerConfig } from "../game/types/game.types";
import {
  MAX_ROOM_PLAYERS,
  PROTOCOL_VERSION,
  parseToHost,
  type LobbySeat,
  type LobbyView,
  type SeatKind,
  type ToGuest,
} from "./protocol";
import type { HostTransport, Link } from "./transport";

/** What the room needs from whoever owns the game state (the zustand store in the app, a stub in tests). */
export interface HostGameAccess {
  getGame(): GameState | null;
  /** Applies a command on behalf of a remote seat. Returns an error message, or null on success. */
  applyRemote(cmd: Command): string | null;
  /** Calls back whenever the game state may have changed. */
  subscribe(cb: () => void): () => void;
  /** Starts (or restarts) a game with these players. */
  start(config: GameConfig): void;
  /** Hands a seat over to the computer. */
  convertToAI(playerId: string): void;
}

export interface HostRoomOptions {
  code: string;
  hostName: string;
  transport: HostTransport;
  access: HostGameAccess;
  /** Resuming after a page reload: who sat where in the running game. */
  restore?: { playerIdByClient: Record<string, string> };
  /** How long a guest may stay silent before being treated as disconnected (0 = never). */
  silenceTimeoutMs?: number;
  /** How long a dropped guest keeps their lobby seat before it is freed. */
  lobbyGraceMs?: number;
  /** How long a new connection may stay silent before it is dropped. */
  helloTimeoutMs?: number;
  onChange?: () => void;
}

interface Seat {
  /** Public seat id – safe to show every player. It is NOT what proves who you are. */
  id: string;
  /**
   * The guest device's private reconnect token (its clientId). Never sent to anyone but the host's own
   * records: if it were public, one guest could claim another's seat and read their hand.
   */
  secret?: string;
  kind: SeatKind;
  name: string;
  avatar: string;
  difficulty?: Difficulty;
  link: Link | null;
  lastSeen: number;
  graceTimer?: ReturnType<typeof setTimeout>;
}

const AVATARS = ["red", "blue", "green", "orange", "purple"];
const AI_NAMES = ["Penny", "Max", "Dot", "Rex", "Ivy", "Sam"];
const HOST_ID = "host";
const HISTORY_FOR_GUESTS = 150;
/** A connection that hasn't introduced itself with a `hello` by now is dropped (override: `helloTimeoutMs`). */
const HELLO_TIMEOUT_MS = 10_000;

const cleanName = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, 16);

/** The host's end of an online game: lobby, seats, command routing and per-player state views. */
export class HostRoom {
  private seats: Seat[] = [];
  private started = false;
  private playerIdBySeat: Record<string, string> = {};
  private unsubscribe: (() => void) | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lastPushed: GameState | null = null;
  private closed = false;
  private nextGuestNo = 1;
  private readonly graceMs: number;

  constructor(private readonly opts: HostRoomOptions) {
    this.graceMs = opts.lobbyGraceMs ?? 15_000;
    const game = opts.access.getGame();
    if (opts.restore && game) this.restoreFrom(game, opts.restore.playerIdByClient);
    else
      this.seats.push({
        id: HOST_ID,
        kind: "host",
        name: cleanName(opts.hostName) || "Host",
        avatar: AVATARS[0]!,
        link: null,
        lastSeen: Date.now(),
      });
  }

  get code() {
    return this.opts.code;
  }
  get hasStarted() {
    return this.started;
  }

  /**
   * Who sits where once the game has started, keyed by each seat's private token (host and computer seats use
   * their own ids). Saved on the host's device so a reloaded host can resume and recognise returning guests.
   */
  seatMap(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const s of this.seats) {
      const playerId = this.playerIdBySeat[s.id];
      if (playerId) out[s.secret ?? s.id] = playerId;
    }
    return out;
  }

  async open(): Promise<void> {
    await this.opts.transport.listen(this.opts.code, (link) => this.accept(link));
    this.unsubscribe = this.opts.access.subscribe(() => this.pushStates());
    const timeout = this.opts.silenceTimeoutMs ?? 35_000;
    if (timeout > 0) {
      this.watchdog = setInterval(
        () => {
          const now = Date.now();
          for (const s of this.seats) if (s.link && s.kind === "guest" && now - s.lastSeen > timeout) s.link.close();
        },
        Math.max(1000, Math.floor(timeout / 4)),
      );
    }
  }

  lobby(): LobbyView {
    return {
      code: this.opts.code,
      started: this.started,
      max: MAX_ROOM_PLAYERS,
      seats: this.seats.map<LobbySeat>((s) => ({
        id: s.id,
        kind: s.kind,
        name: s.name,
        avatar: s.avatar,
        connected: s.kind === "guest" ? !!s.link : true,
        ...(s.difficulty ? { difficulty: s.difficulty } : {}),
      })),
    };
  }

  /* ----------------------------------- lobby controls (host UI) ----------------------------------- */

  addComputer(difficulty: Difficulty = "medium"): boolean {
    if (this.started || this.seats.length >= MAX_ROOM_PLAYERS) return false;
    const taken = new Set(this.seats.map((s) => s.name.toLowerCase()));
    const name = AI_NAMES.find((n) => !taken.has(n.toLowerCase())) ?? `Bot ${this.seats.length + 1}`;
    this.seats.push({
      id: `ai-${Date.now().toString(36)}-${this.seats.length}`,
      kind: "ai",
      name,
      avatar: this.freeAvatar(),
      difficulty,
      link: null,
      lastSeen: Date.now(),
    });
    this.changed();
    return true;
  }

  /** Lobby: removes (kicks) a seat. */
  removeSeat(seatId: string): void {
    if (this.started || seatId === HOST_ID) return;
    const seat = this.seats.find((s) => s.id === seatId);
    if (!seat) return;
    this.dropSeat(seat, "The host removed you from the room.");
    this.changed();
  }

  startGame(): string | null {
    if (this.started) return "The game has already started";
    if (this.seats.length < 2) return "You need at least two players";
    if (this.seats.some((s) => s.kind === "guest" && !s.link))
      return "Someone has lost their connection – wait for them or remove them";
    this.launch();
    return null;
  }

  /** After a game ends: deal a new game to the same seats. */
  restart(): void {
    if (!this.started) return;
    this.launch();
  }

  /** Mid-game: give a (disconnected) player's seat to the computer so the game can go on. */
  convertToComputer(seatId: string): void {
    const seat = this.seats.find((s) => s.id === seatId);
    const playerId = this.playerIdBySeat[seatId];
    if (!this.started || !seat || seat.kind !== "guest" || !playerId) return;
    this.opts.access.convertToAI(playerId);
    seat.kind = "ai";
    seat.difficulty = "medium";
    this.send(seat.link, { t: "closed", reason: "The host replaced you with a computer player." });
    this.hangUpSoon(seat.link);
    seat.link = null;
    this.changed();
    this.lastPushed = null;
    this.pushStates();
  }

  close(reason = "The host closed the room."): void {
    if (this.closed) return;
    this.closed = true;
    for (const s of this.seats) {
      clearTimeout(s.graceTimer);
      this.send(s.link, { t: "closed", reason });
      this.hangUpSoon(s.link);
      s.link = null;
    }
    this.unsubscribe?.();
    if (this.watchdog) clearInterval(this.watchdog);
    this.opts.transport.close();
  }

  /* --------------------------------------- connections --------------------------------------- */

  private accept(link: Link): void {
    if (this.closed) return link.close();
    // A link that never says hello (a stale or half-open attempt) must not sit around forever.
    const introduce = setTimeout(() => {
      if (!this.seatOf(link)) link.close();
    }, this.opts.helloTimeoutMs ?? HELLO_TIMEOUT_MS);
    link.onMessage((raw) => this.onMessage(link, raw));
    link.onClose(() => {
      clearTimeout(introduce);
      this.onLinkClosed(link);
    });
  }

  private seatOf(link: Link): Seat | undefined {
    return this.seats.find((s) => s.link === link);
  }

  private onMessage(link: Link, raw: unknown): void {
    const msg = parseToHost(raw);
    if (!msg) return;
    const seat = this.seatOf(link);
    if (seat) seat.lastSeen = Date.now();
    switch (msg.t) {
      case "hello":
        return this.onHello(link, msg.v, msg.clientId, msg.name);
      case "ping":
        return this.send(link, { t: "pong" });
      case "bye":
        if (seat) {
          if (this.started) this.detach(seat);
          else this.dropSeat(seat);
          this.changed();
        }
        return link.close();
      case "cmd": {
        if (!seat) return this.send(link, { t: "error", message: "Join the room first." });
        const playerId = this.playerIdBySeat[seat.id];
        if (!this.started || !playerId) return this.send(link, { t: "error", message: "The game hasn't started yet." });
        if (msg.cmd.playerId !== playerId) return this.send(link, { t: "error", message: "That isn't your seat." });
        const err = this.opts.access.applyRemote(msg.cmd);
        if (err) this.send(link, { t: "error", message: err });
      }
    }
  }

  private onHello(link: Link, version: number, clientId: string, rawName: string): void {
    const reject = (reason: string) => {
      this.send(link, { t: "reject", reason });
      setTimeout(() => link.close(), 50); // let the message out first
    };
    if (version !== PROTOCOL_VERSION)
      return reject("This game was opened with a different version of the page. Refresh and try again.");
    const known = this.seats.find((s) => s.secret === clientId);
    if (known?.kind === "guest") {
      this.attach(known, link);
      this.welcome(known);
      return this.changed();
    }
    if (known) return reject("The host replaced you with a computer player.");
    if (this.started) return reject("This game has already started.");
    if (this.seats.length >= MAX_ROOM_PLAYERS) return reject("This room is full.");
    const seat: Seat = {
      id: `g${this.nextGuestNo++}`,
      secret: clientId,
      kind: "guest",
      name: this.uniqueName(cleanName(rawName) || "Guest"),
      avatar: this.freeAvatar(),
      link: null,
      lastSeen: Date.now(),
    };
    this.seats.push(seat);
    this.attach(seat, link);
    this.welcome(seat);
    this.changed();
  }

  private attach(seat: Seat, link: Link): void {
    clearTimeout(seat.graceTimer);
    if (seat.link && seat.link !== link) {
      const old = seat.link;
      seat.link = null; // so its close event doesn't mark the seat disconnected
      old.close();
    }
    seat.link = link;
    seat.lastSeen = Date.now();
  }

  private welcome(seat: Seat): void {
    this.send(seat.link, { t: "welcome", lobby: this.lobby(), seatId: seat.id });
    if (this.started) this.pushState(seat);
  }

  private onLinkClosed(link: Link): void {
    const seat = this.seatOf(link);
    if (!seat) return;
    seat.link = null;
    if (!this.started && this.graceMs > 0) {
      seat.graceTimer = setTimeout(() => {
        if (!seat.link && !this.started) {
          this.seats = this.seats.filter((s) => s !== seat);
          this.changed();
        }
      }, this.graceMs);
    } else if (!this.started) {
      this.seats = this.seats.filter((s) => s !== seat);
    }
    this.changed();
  }

  private detach(seat: Seat): void {
    seat.link = null;
  }

  private dropSeat(seat: Seat, reason?: string): void {
    clearTimeout(seat.graceTimer);
    this.seats = this.seats.filter((s) => s !== seat);
    if (seat.link) {
      if (reason) this.send(seat.link, { t: "closed", reason });
      const l = seat.link;
      seat.link = null;
      this.hangUpSoon(l);
    }
  }

  /* ----------------------------------------- the game ----------------------------------------- */

  private launch(): void {
    const players: PlayerConfig[] = this.seats.map((s) => ({
      name: s.name,
      type: s.kind === "ai" ? "ai" : "human",
      avatar: s.avatar,
      ...(s.kind === "ai" ? { difficulty: s.difficulty ?? "medium" } : {}),
    }));
    this.playerIdBySeat = {};
    this.seats.forEach((s, i) => (this.playerIdBySeat[s.id] = `p${i + 1}`));
    this.started = true;
    this.lastPushed = null;
    this.opts.access.start({ mode: "online", players });
    this.changed();
    this.pushStates();
  }

  private restoreFrom(game: GameState, playerIdByKey: Record<string, string>): void {
    this.started = true;
    for (const p of game.players) {
      const key = Object.keys(playerIdByKey).find((k) => playerIdByKey[k] === p.id) ?? `ai-${p.id}`;
      const isGuestToken = key !== HOST_ID && !key.startsWith("ai-");
      const kind: SeatKind = key === HOST_ID ? "host" : p.type === "ai" ? "ai" : "guest";
      const id = key === HOST_ID || !isGuestToken ? key : `g${this.nextGuestNo++}`;
      this.playerIdBySeat[id] = p.id;
      this.seats.push({
        id,
        ...(isGuestToken ? { secret: key } : {}),
        kind,
        name: p.name,
        avatar: p.avatar,
        ...(p.difficulty ? { difficulty: p.difficulty } : {}),
        link: null,
        lastSeen: Date.now(),
      });
    }
  }

  private pushStates(): void {
    const game = this.opts.access.getGame();
    if (!game || !this.started || game === this.lastPushed) return;
    this.lastPushed = game;
    for (const s of this.seats) this.pushState(s);
  }

  private pushState(seat: Seat): void {
    const game = this.opts.access.getGame();
    const playerId = this.playerIdBySeat[seat.id];
    if (!game || !playerId || !seat.link || seat.kind !== "guest") return;
    const view = redactForPlayer(game, playerId);
    view.history = view.history.slice(-HISTORY_FOR_GUESTS);
    this.send(seat.link, { t: "state", game: view, playerId });
  }

  private changed(): void {
    if (this.closed) return;
    const lobby = this.lobby();
    for (const s of this.seats) if (s.kind === "guest") this.send(s.link, { t: "lobby", lobby });
    this.opts.onChange?.();
  }

  /** Closes a link a moment later so a farewell message sent just before it gets out first. */
  private hangUpSoon(link: Link | null): void {
    if (link) setTimeout(() => link.close(), 100);
  }

  private send(link: Link | null, msg: ToGuest): void {
    if (!link) return;
    try {
      link.send(msg);
    } catch {
      /* the close handler cleans up */
    }
  }

  private uniqueName(base: string): string {
    const taken = new Set(this.seats.map((s) => s.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) {
      const candidate = `${base.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private freeAvatar(): string {
    const used = new Set(this.seats.map((s) => s.avatar));
    return AVATARS.find((a) => !used.has(a)) ?? AVATARS[this.seats.length % AVATARS.length]!;
  }
}
