import { describe, expect, it, vi } from "vitest";
import type { RelayBus } from "../../online/mqttSocket";
import { createRelayGuest, createRelayHost } from "../../online/relayTransport";
import type { Link } from "../../online/transport";

/** Two ends that share a topic map, the way a broker would, without leaving the test. */
function localBroker() {
  const topics = new Map<string, Set<(data: string) => void>>();
  const wire: string[] = [];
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
        wire.push(data);
        for (const cb of [...(topics.get(topic) ?? [])]) cb(data);
      },
      onDown() {},
      close() {
        for (const { topic, cb } of mine) topics.get(topic)?.delete(cb);
      },
    };
  };
  return { connect, wire };
}

describe("encrypted room relay", () => {
  it("lets a guest join and keeps both players' messages off the wire in clear text", async () => {
    const net = localBroker();
    const host = createRelayHost(net.connect);
    const guestGot: unknown[] = [];
    const hostGot: unknown[] = [];
    let hostLink: Link | null = null;
    await host.listen("ABCDE", (link) => {
      hostLink = link;
      link.onMessage((m) => hostGot.push(m));
    });
    const guest = await createRelayGuest(net.connect).connect("ABCDE");
    guest.onMessage((m) => guestGot.push(m));

    guest.send({ secret: "Fran holds Mayfair" });
    await vi.waitFor(() => expect(hostGot).toEqual([{ secret: "Fran holds Mayfair" }]));
    hostLink!.send({ secret: "Gina holds Park Lane" });
    await vi.waitFor(() => expect(guestGot).toEqual([{ secret: "Gina holds Park Lane" }]));

    const raw = net.wire.join("\n");
    expect(raw).not.toContain("Mayfair");
    expect(raw).not.toContain("Park Lane");
    expect(raw).not.toContain("Fran holds");
    expect(raw).not.toContain("Gina holds");

    guest.close();
    host.close();
  });
});
