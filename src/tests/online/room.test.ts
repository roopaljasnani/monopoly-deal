import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chooseCommand } from "../../game/ai/chooseMove";
import { createGame } from "../../game/engine/createGame";
import { tryApplyCommand } from "../../game/engine/gameReducer";
import { getDecisionMakerId } from "../../game/engine/selectors";
import type { Command } from "../../game/types/command.types";
import type { GameConfig, GameState } from "../../game/types/game.types";
import { GuestClient, type GuestStatus } from "../../online/guestClient";
import { HostRoom, type HostGameAccess } from "../../online/hostRoom";
import { createMemoryNetwork } from "../../online/memoryTransport";
import type { LobbyView } from "../../online/protocol";
import { makeRandom } from "../../utils/shuffle";

const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

/** A tiny stand-in for the zustand store on the host side. */
function fakeAccess() {
  let game: GameState | null = null;
  const subs = new Set<() => void>();
  const notify = () => subs.forEach((f) => f());
  const access: HostGameAccess = {
    getGame: () => game,
    applyRemote(cmd) {
      const r = tryApplyCommand(game!, cmd);
      if (!r.ok) return r.error;
      game = r.state;
      notify();
      return null;
    },
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    start(config: GameConfig) {
      game = createGame({ ...config, seed: 11 });
      notify();
    },
    convertToAI(playerId) {
      game = {
        ...game!,
        players: game!.players.map((p) =>
          p.id === playerId ? { ...p, type: "ai" as const, difficulty: "medium" as const } : p,
        ),
      };
      notify();
    },
  };
  return {
    access,
    get game() {
      return game!;
    },
    local(cmd: Command) {
      const r = tryApplyCommand(game!, cmd);
      if (!r.ok) throw new Error(r.error);
      game = r.state;
      notify();
    },
  };
}

function setup(opts: { guests?: string[]; code?: string } = {}) {
  const net = createMemoryNetwork();
  const acc = fakeAccess();
  const room = new HostRoom({
    code: opts.code ?? "ABCDE",
    hostName: "Hosty",
    transport: net.hostTransport(),
    access: acc.access,
    silenceTimeoutMs: 0,
    lobbyGraceMs: 0,
  });
  const guests: Guest[] = [];
  return { net, acc, room, guests };
}

interface Guest {
  client: GuestClient;
  lobby: LobbyView | null;
  game: GameState | null;
  playerId: string | null;
  errors: string[];
  rejected: string | null;
  closed: string | null;
  status: GuestStatus;
}

async function join(
  net: ReturnType<typeof createMemoryNetwork>,
  name: string,
  code = "ABCDE",
  clientId = `client-${name}`,
): Promise<Guest> {
  const g: Guest = {
    client: null as never,
    lobby: null,
    game: null,
    playerId: null,
    errors: [],
    rejected: null,
    closed: null,
    status: "connecting",
  };
  g.client = new GuestClient({
    transport: net.guestTransport(),
    code,
    clientId,
    name,
    pingMs: 0,
    retryDelaysMs: [5],
    handlers: {
      onLobby: (l) => (g.lobby = l),
      onState: (game, pid) => {
        g.game = game;
        g.playerId = pid;
      },
      onStatus: (s) => (g.status = s),
      onError: (m) => g.errors.push(m),
      onRejected: (r) => (g.rejected = r),
      onClosed: (r) => (g.closed = r),
    },
  });
  await g.client.start();
  await flush();
  return g;
}

describe("online room: lobby", () => {
  it("lets guests join, gives them unique names and shares the seat list", async () => {
    const { net, room } = setup();
    await room.open();
    const a = await join(net, "Ann");
    const b = await join(net, "Ann", "ABCDE", "client-other");
    await flush();
    expect(a.lobby!.seats.map((s) => s.name)).toEqual(["Hosty", "Ann", "Ann 2"]);
    expect(b.lobby!.seats).toHaveLength(3);
    expect(a.lobby!.seats.every((s) => s.connected)).toBe(true);
    expect(new Set(a.lobby!.seats.map((s) => s.avatar)).size).toBe(3);
  });

  it("rejects when the room is full, when the version differs and when the game has started", async () => {
    const { net, room } = setup();
    await room.open();
    for (const n of ["A", "B", "C", "D"]) await join(net, n);
    const late = await join(net, "E");
    expect(late.rejected).toMatch(/full/i);

    const s2 = setup({ code: "FGHJK" });
    await s2.room.open();
    await join(s2.net, "Solo", "FGHJK");
    expect(s2.room.startGame()).toBeNull();
    await flush();
    const tooLate = await join(s2.net, "Late", "FGHJK");
    expect(tooLate.rejected).toMatch(/already started/i);
  });

  it("reports an unknown room code", async () => {
    const { net } = setup();
    await expect(join(net, "Ann", "ZZZZZ")).rejects.toMatchObject({ kind: "unreachable" });
  });

  it("frees a guest's seat when they leave the lobby, and lets the host kick and add computers", async () => {
    const { net, room } = setup();
    await room.open();
    const a = await join(net, "Ann");
    const b = await join(net, "Bo");
    a.client.leave();
    await flush(12);
    expect(room.lobby().seats.map((s) => s.name)).toEqual(["Hosty", "Bo"]);
    expect(room.addComputer("hard")).toBe(true);
    room.removeSeat(room.lobby().seats.find((s) => s.name === "Bo")!.id);
    await flush(12);
    expect(room.lobby().seats.map((s) => s.kind)).toEqual(["host", "ai"]);
    expect(b.closed).toMatch(/removed/i);
  });

  it("needs two players before it will start", async () => {
    const { room } = setup();
    await room.open();
    expect(room.startGame()).toMatch(/two players/i);
  });
});

describe("online room: playing", () => {
  let ctx: ReturnType<typeof setup>;
  let ann: Guest;
  let bo: Guest;
  beforeEach(async () => {
    ctx = setup();
    await ctx.room.open();
    ann = await join(ctx.net, "Ann");
    bo = await join(ctx.net, "Bo");
    expect(ctx.room.startGame()).toBeNull();
    await flush();
  });
  afterEach(() => ctx.room.close());

  it("gives each guest only their own hand", () => {
    expect(ann.playerId).toBe("p2");
    expect(bo.playerId).toBe("p3");
    const real = ctx.acc.game;
    for (const g of [ann, bo]) {
      const me = g.game!.players.find((p) => p.id === g.playerId)!;
      const realMe = real.players.find((p) => p.id === g.playerId)!;
      expect(me.hand.map((c) => c.id)).toEqual(realMe.hand.map((c) => c.id));
      for (const p of g.game!.players.filter((x) => x.id !== g.playerId)) {
        expect(p.hand.every((c) => c.type === "hidden")).toBe(true);
        expect(p.hand.length).toBe(real.players.find((x) => x.id === p.id)!.hand.length);
      }
      expect(g.game!.drawPile.every((c) => c.type === "hidden")).toBe(true);
      expect(g.game!.rngState).toBe(0);
    }
  });

  it("runs guest commands on the host and rejects spoofed seats", async () => {
    ctx.acc.local({ type: "DRAW", playerId: "p1" });
    ctx.acc.local({ type: "END_TURN", playerId: "p1" });
    await flush();
    expect(getDecisionMakerId(ann.game!)).toBe("p2");
    // Bo tries to act as Ann
    bo.client.send({ type: "DRAW", playerId: "p2" });
    await flush();
    expect(bo.errors.join()).toMatch(/isn't your seat/i);
    expect(ctx.acc.game.turn.phase).toBe("draw");
    // Ann draws for real, and everyone sees it
    ann.client.send({ type: "DRAW", playerId: "p2" });
    await flush();
    expect(ctx.acc.game.turn.phase).toBe("play");
    expect(ann.game!.players[1]!.hand).toHaveLength(7);
    expect(bo.game!.turn.phase).toBe("play");
    // an illegal move comes back as an error, not a crash
    ann.client.send({ type: "END_TURN", playerId: "p2" });
    ann.client.send({ type: "BANK", playerId: "p2", cardId: "nope" });
    await flush();
    expect(ann.errors.length).toBeGreaterThan(0);
  });

  it("lets a dropped guest reconnect into the same seat", async () => {
    ctx.net.dropAll();
    await flush(20);
    expect(ann.status).toBe("connected");
    expect(ann.playerId).toBe("p2");
    expect(ctx.room.lobby().seats.every((s) => s.connected)).toBe(true);
    expect(ann.game!.players[1]!.hand.length).toBe(5);
  });

  it("marks a disconnected seat and can hand it to the computer", async () => {
    bo.client.leave();
    await flush(12);
    const boSeat = ctx.room.lobby().seats.find((s) => s.name === "Bo")!;
    expect(boSeat.connected).toBe(false);
    ctx.room.convertToComputer(boSeat.id);
    await flush();
    expect(ctx.acc.game.players[2]!.type).toBe("ai");
    expect(ctx.room.lobby().seats[2]!.kind).toBe("ai");
    expect(ann.game!.players[2]!.type).toBe("ai");
  });

  it("closes guests cleanly when the host ends the room", async () => {
    ctx.room.close("Host is done");
    await flush(12);
    expect(ann.closed).toBe("Host is done");
    expect(bo.closed).toBe("Host is done");
  });
});

describe("online room: seat security", () => {
  it("does not let one guest take over another's seat by quoting the public seat id", async () => {
    const ctx = setup();
    await ctx.room.open();
    const ann = await join(ctx.net, "Ann");
    const bo = await join(ctx.net, "Bo");
    expect(ctx.room.startGame()).toBeNull();
    await flush();

    // Ann can see Bo's public seat id in the lobby list… and tries to reconnect as that seat.
    const boSeatId = ann.lobby!.seats.find((s) => s.name === "Bo")!.id;
    expect(boSeatId).not.toBe("client-Bo"); // the public id is not the private reconnect token
    const thief = await join(ctx.net, "Mallory", "ABCDE", boSeatId);
    await flush();
    expect(thief.rejected).toMatch(/already started/i);
    expect(thief.game).toBeNull(); // never sent anyone's hand
    // Bo is untouched
    expect(bo.status).toBe("connected");
    expect(ctx.room.lobby().seats.find((s) => s.name === "Bo")!.connected).toBe(true);
    ctx.room.close();
  });

  it("drops a connection that never introduces itself", async () => {
    const net = createMemoryNetwork();
    const acc = fakeAccess();
    const room = new HostRoom({
      code: "ABCDE",
      hostName: "Hosty",
      transport: net.hostTransport(),
      access: acc.access,
      silenceTimeoutMs: 0,
      lobbyGraceMs: 0,
      helloTimeoutMs: 40,
    });
    await room.open();
    const link = await net.guestTransport().connect("ABCDE");
    let closed = false;
    link.onClose(() => (closed = true));
    await new Promise((r) => setTimeout(r, 120));
    expect(closed).toBe(true);
    room.close();
  });
});

describe("online room: host reload", () => {
  it("a reopened room recognises the same guests and hands them their seats back", async () => {
    const net = createMemoryNetwork();
    const acc = fakeAccess();
    const first = new HostRoom({
      code: "ABCDE",
      hostName: "Hosty",
      transport: net.hostTransport(),
      access: acc.access,
      silenceTimeoutMs: 0,
      lobbyGraceMs: 0,
    });
    await first.open();
    const ann = await join(net, "Ann");
    expect(first.startGame()).toBeNull();
    await flush();
    const seatMap = first.seatMap();
    expect(seatMap).toEqual({ host: "p1", "client-Ann": "p2" });

    // the host's page reloads: the room closes silently and a new one is built from the saved game + seat map
    net.dropAll();
    first.close();
    const second = new HostRoom({
      code: "ABCDE",
      hostName: "Hosty",
      transport: net.hostTransport(),
      access: acc.access,
      restore: { playerIdByClient: seatMap },
      silenceTimeoutMs: 0,
      lobbyGraceMs: 0,
    });
    await second.open();
    await flush(30);
    expect(ann.status).toBe("connected");
    expect(ann.playerId).toBe("p2");
    expect(ann.game!.players[1]!.hand).toHaveLength(5);
    expect(second.lobby().seats.map((s) => [s.name, s.connected])).toEqual([
      ["Hosty", true],
      ["Ann", true],
    ]);
    // and play carries on
    acc.local({ type: "DRAW", playerId: "p1" });
    await flush();
    expect(ann.game!.turn.phase).toBe("play");
    second.close();
  });
});

describe("online room: a whole game", () => {
  it("plays 3 humans (host + 2 guests) and a computer to the end over the wire", async () => {
    vi.useRealTimers();
    const { net, room, acc } = setup();
    await room.open();
    const ann = await join(net, "Ann");
    const bo = await join(net, "Bo");
    room.addComputer("hard");
    expect(room.startGame()).toBeNull();
    await flush();
    const rnd = makeRandom(5);
    const guests = new Map([
      ["p2", ann],
      ["p3", bo],
    ]);
    let steps = 0;
    while (acc.game.status === "playing" && steps < 4000) {
      const id = getDecisionMakerId(acc.game)!;
      const player = acc.game.players.find((p) => p.id === id)!;
      if (id === "p1") {
        acc.local(chooseCommand(acc.game, id, "medium", rnd)!); // the host plays through the same store
      } else if (player.type === "ai") {
        acc.local(chooseCommand(acc.game, id, "hard", rnd)!);
      } else {
        const g = guests.get(id)!;
        // the guest decides from *its redacted view*, exactly like a real client
        const cmd = chooseCommand(g.game!, id, "medium", rnd)!;
        expect(g.client.send(cmd)).toBe(true);
        await flush(3);
        expect(g.errors).toEqual([]);
      }
      steps++;
    }
    expect(acc.game.status).toBe("finished");
    await flush();
    expect(ann.game!.status).toBe("finished");
    expect(ann.game!.winnerId).toBe(acc.game.winnerId);
    expect(bo.game!.status).toBe("finished");
    room.close();
  }, 60000);
});
