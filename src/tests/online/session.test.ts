import { describe, expect, it } from "vitest";
import { createMemoryNetwork } from "../../online/memoryTransport";
import { createOnlineStore, type OnlineDeps } from "../../online/onlineStore";
import { createGameStore } from "../../store/gameStore";

/** A fully isolated online session: its own game store, its own saved identity, a shared fake network. */
function party(net: ReturnType<typeof createMemoryNetwork>, id: string) {
  const games = createGameStore(null);
  const kv = new Map<string, string>();
  const deps: OnlineDeps = {
    transports: { host: () => net.hostTransport(), guest: () => net.guestTransport() },
    games,
    session: {
      load: () => (kv.has("s") ? JSON.parse(kv.get("s")!) : null),
      save: (s) => void kv.set("s", JSON.stringify(s)),
      clear: () => void kv.delete("s"),
      clientId: () => id,
    },
    clearSavedGame: () => {},
  };
  return { games, online: createOnlineStore(deps), kv };
}

const settle = () => new Promise((r) => setTimeout(r, 30));

describe("independent online sessions", () => {
  it("a host and two guests play side by side in one process, each with their own store", async () => {
    const net = createMemoryNetwork();
    const host = party(net, "host-device");
    const ann = party(net, "ann-device");
    const bo = party(net, "bo-device");

    expect(await host.online.getState().host("Hosty")).toBe(true);
    const code = host.online.getState().code!;
    expect(await ann.online.getState().join(code, "Ann")).toBe(true);
    expect(await bo.online.getState().join(code, "Bo")).toBe(true);
    await settle();
    expect(host.online.getState().lobby!.seats.map((s) => s.name)).toEqual(["Hosty", "Ann", "Bo"]);
    expect(ann.online.getState().phase).toBe("lobby");

    expect(host.online.getState().startGame()).toBeNull();
    await settle();

    // each store holds its own view of the same game
    const hostGame = host.games.getState().game!;
    const annGame = ann.games.getState().game!;
    expect(hostGame.players.map((p) => p.name)).toEqual(["Hosty", "Ann", "Bo"]);
    expect(ann.games.getState().localPlayerId).toBe("p2");
    expect(bo.games.getState().localPlayerId).toBe("p3");
    expect(annGame.players[1]!.hand.map((c) => c.id)).toEqual(hostGame.players[1]!.hand.map((c) => c.id));
    expect(annGame.players[0]!.hand.every((c) => c.type === "hidden")).toBe(true);
    expect(ann.online.getState().phase).toBe("playing");

    // a host action reaches the guests; a guest action reaches the host
    host.games.getState().dispatch({ type: "DRAW", playerId: "p1" });
    host.games.getState().dispatch({ type: "END_TURN", playerId: "p1" });
    await settle();
    expect(ann.games.getState().game!.turn.turnNumber).toBe(2);
    ann.games.getState().dispatch({ type: "DRAW", playerId: "p2" });
    await settle();
    expect(host.games.getState().game!.players[1]!.hand).toHaveLength(7);
    expect(bo.games.getState().game!.players[1]!.hand.every((c) => c.type === "hidden")).toBe(true);

    // leaving cleans up only that party
    ann.online.getState().leave();
    await settle();
    expect(ann.games.getState().game).toBeNull();
    expect(host.online.getState().lobby!.seats.find((s) => s.name === "Ann")!.connected).toBe(false);
    expect(bo.games.getState().game).not.toBeNull();
    host.online.getState().leave();
    bo.online.getState().leave();
  });
});
