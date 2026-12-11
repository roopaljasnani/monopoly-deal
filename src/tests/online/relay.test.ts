import { describe, expect, it, vi } from "vitest";
import type { RelayBus } from "../../online/mqttSocket";
import { createRelayGuest, createRelayHost, roomSecrets } from "../../online/relayTransport";
import { TransportError, type Link } from "../../online/transport";

/** Two ends that share a topic map, the way a broker would, without leaving the test. */
function localBroker() {
  const topics = new Map<string, Set<(data: string) => void>>();
  const wire: { topic: string; data: string }[] = [];
  const connect = async (): Promise<RelayBus> => {
    const mine: { topic: string; cb: (data: string) => void }[] = [];
    return {
      async subscribe(topic, cb) {
        let set = topics.get(topic);
        if (!set) topics.set(topic, (set = new Set()));
        set.add(cb);
        mine.push({ topic, cb });
      },
      publish(topic, data) {
        wire.push({ topic, data });
        for (const cb of Array.from(topics.get(topic) ?? [])) cb(data);
      },
      onDown() {},
      close() {
        for (const { topic, cb } of mine) topics.get(topic)?.delete(cb);
      },
    };
  };
  return { connect, wire, topics };
}

const broken = async (): Promise<RelayBus> => {
  throw new Error("blocked");
};

async function openRoom(code = "ABCDE", brokers = [localBroker()]) {
  const host = createRelayHost(brokers.map((b) => b.connect));
  const hostGot: unknown[] = [];
  const links: Link[] = [];
  await host.listen(code, (link) => {
    links.push(link);
    link.onMessage((m) => hostGot.push(m));
  });
  return { host, hostGot, links, brokers };
}

describe("encrypted room relay", () => {
  it("lets a guest join and keeps both players' messages off the wire in clear text", async () => {
    const net = localBroker();
    const { host, hostGot, links } = await openRoom("ABCDE", [net]);
    const guestGot: unknown[] = [];
    const guest = await createRelayGuest(net.connect).connect("ABCDE");
    guest.onMessage((m) => guestGot.push(m));

    guest.send({ secret: "Fran holds Mayfair" });
    await vi.waitFor(() => expect(hostGot).toEqual([{ secret: "Fran holds Mayfair" }]));
    links[0]!.send({ secret: "Gina holds Park Lane" });
    await vi.waitFor(() => expect(guestGot).toEqual([{ secret: "Gina holds Park Lane" }]));

    const raw = net.wire.map((w) => w.data + w.topic).join("\n");
    for (const leak of ["Mayfair", "Park Lane", "Fran holds", "Gina holds", "ABCDE"]) expect(raw).not.toContain(leak);

    guest.close();
    host.close();
  });

  it("does not put the room code in any topic name", async () => {
    const net = localBroker();
    const { host } = await openRoom("QWXYZ", [net]);
    const guest = await createRelayGuest(net.connect).connect("QWXYZ");
    expect([...net.topics.keys()].join(" ").toLowerCase()).not.toContain("qwxyz");
    guest.close();
    host.close();
  });

  it("ignores a join request from someone who doesn't know the room code", async () => {
    const net = localBroker();
    const { host, links } = await openRoom("ABCDE", [net]);
    const real = await roomSecrets("ABCDE");
    const wrong = await roomSecrets("ZZZZZ");
    // An attacker who learned the topic (but not the code) tries to join with a MAC made from a guess.
    const ch = "aabbccddeeff0011";
    const pub = "A".repeat(87);
    const bus = await net.connect();
    bus.publish(real.hostTopic, JSON.stringify({ t: "open", ch, pub, mac: await wrong.mac(["open", ch, pub]) }));
    await new Promise((r) => setTimeout(r, 80));
    expect(links).toHaveLength(0);
    host.close();
  });

  it("refuses a forged answer from someone who doesn't know the room code (no man-in-the-middle)", async () => {
    const net = localBroker(); // note: no real host is listening
    const attacker = await net.connect();
    const wrong = await roomSecrets("ZZZZZ");
    const real = await roomSecrets("ABCDE");
    // Watch the guest's `open`, then answer it with an `accept` signed with the wrong room key.
    await attacker.subscribe(real.hostTopic, async (raw) => {
      const open = JSON.parse(raw) as { ch: string; pub: string };
      const pub = "B".repeat(87);
      attacker.publish(
        real.guestTopic(open.ch),
        JSON.stringify({ t: "accept", ch: open.ch, pub, mac: await wrong.mac(["accept", open.ch, open.pub, pub]) }),
      );
    });
    await expect(createRelayGuest(net.connect, { answerMs: 400 }).connect("ABCDE")).rejects.toMatchObject({
      kind: "timeout",
    });
  });

  it("drops a replayed message instead of delivering it twice", async () => {
    const net = localBroker();
    const { host, hostGot } = await openRoom("ABCDE", [net]);
    const guest = await createRelayGuest(net.connect).connect("ABCDE");
    guest.send({ hello: 1 });
    await vi.waitFor(() => expect(hostGot).toHaveLength(1));
    const captured = net.wire.filter((w) => w.data.includes('"t":"data"')).at(-1)!;
    const attacker = await net.connect();
    attacker.publish(captured.topic, captured.data); // replay, byte for byte
    attacker.publish(captured.topic, captured.data);
    await new Promise((r) => setTimeout(r, 80));
    expect(hostGot).toEqual([{ hello: 1 }]);
    guest.close();
    host.close();
  });

  it("works if one broker is down or blocked, and when the host and guest end up on different ones", async () => {
    const a = localBroker();
    const b = localBroker();
    const { host, hostGot } = await openRoom("ABCDE", [a, b]); // host listens on both

    // guest A can only reach broker `a`; guest B has a dead broker first, then `b`
    const onlyA = await createRelayGuest(a.connect).connect("ABCDE");
    const viaB = await createRelayGuest([broken, b.connect]).connect("ABCDE");
    onlyA.send("from-a");
    viaB.send("from-b");
    await vi.waitFor(() => expect(hostGot.sort()).toEqual(["from-a", "from-b"]));
    onlyA.close();
    viaB.close();
    host.close();
  });

  it("tells the guest when no broker can be reached at all", async () => {
    await expect(createRelayGuest([broken, broken], { answerMs: 500 }).connect("ABCDE")).rejects.toBeInstanceOf(
      TransportError,
    );
    await expect(createRelayHost([broken]).listen("ABCDE", () => {})).rejects.toMatchObject({ kind: "network" });
  });

  it("frees a host link when its guest leaves, so a room keeps accepting joins and reconnects", async () => {
    const net = localBroker();
    const { host, links } = await openRoom("ABCDE", [net]);
    // more connect/disconnect cycles than the host's cap on simultaneous links
    for (let i = 0; i < 20; i++) {
      const guest = await createRelayGuest(net.connect).connect("ABCDE");
      guest.close();
      await vi.waitFor(() => expect(links.length).toBe(i + 1));
      await new Promise((r) => setTimeout(r, 30));
    }
    expect(links).toHaveLength(20);
    host.close();
  }, 30000);

  it("delivers a big message followed by small ones in order, never mistaking one for a replay", async () => {
    const net = localBroker();
    const { host, hostGot } = await openRoom("ABCDE", [net]);
    const guest = await createRelayGuest(net.connect).connect("ABCDE");
    guest.send({ n: 0, blob: "x".repeat(200_000) });
    for (let n = 1; n <= 6; n++) guest.send({ n });
    await vi.waitFor(() => expect(hostGot).toHaveLength(7));
    expect(hostGot.map((m) => (m as { n: number }).n)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    guest.close();
    host.close();
  });

  it("is not blocked by a flood of junk join requests", async () => {
    const net = localBroker();
    const { host, links } = await openRoom("ABCDE", [net]);
    const real = await roomSecrets("ABCDE");
    const flooder = await net.connect();
    for (let i = 0; i < 60; i++) {
      const ch = `aa${String(i).padStart(14, "0")}`;
      flooder.publish(real.hostTopic, JSON.stringify({ t: "open", ch, pub: "A".repeat(87), mac: "AAAA" }));
    }
    const guest = await createRelayGuest(net.connect).connect("ABCDE");
    expect(links).toHaveLength(1);
    guest.close();
    host.close();
  });

  it("leaves no ghost link behind when two brokers both answer", async () => {
    const a = localBroker();
    const b = localBroker();
    const { host, links } = await openRoom("ABCDE", [a, b]);
    const guest = await createRelayGuest([a.connect, b.connect]).connect("ABCDE");
    await new Promise((r) => setTimeout(r, 150));
    expect(links.length).toBeLessThanOrEqual(2); // the loser may be announced, but never lingers un-introduced
    guest.close();
    host.close();
  });
});
