import { TransportError, type GuestTransport, type HostTransport, type Link } from "./transport";

/**
 * An in-process "network" with the same contract as the real transport. Used by the tests (and handy
 * for debugging): messages are JSON round-tripped and delivered asynchronously, like a real wire.
 */
export function createMemoryNetwork() {
  const hosts = new Map<string, (link: Link) => void>();
  let linkSeq = 0;
  const live = new Set<MemoryLink>();

  class MemoryLink implements Link {
    readonly id = `mem-${++linkSeq}`;
    peer!: MemoryLink;
    closed = false;
    private msgCb: (m: unknown) => void = () => {};
    private closeCb: () => void = () => {};
    send(msg: unknown) {
      if (this.closed) return;
      const wire = JSON.parse(JSON.stringify(msg)) as unknown;
      queueMicrotask(() => {
        if (!this.peer.closed) this.peer.msgCb(wire);
      });
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      live.delete(this);
      queueMicrotask(() => this.closeCb());
      if (!this.peer.closed) {
        this.peer.closed = true;
        live.delete(this.peer);
        queueMicrotask(() => this.peer.closeCb());
      }
    }
    onMessage(cb: (m: unknown) => void) {
      this.msgCb = cb;
    }
    onClose(cb: () => void) {
      this.closeCb = cb;
    }
  }

  return {
    hostTransport(): HostTransport {
      let mine: string | null = null;
      return {
        async listen(code, onLink) {
          if (hosts.has(code)) throw new TransportError("taken", "Room code already in use");
          hosts.set(code, onLink);
          mine = code;
        },
        close() {
          if (mine) hosts.delete(mine);
          mine = null;
        },
      };
    },
    guestTransport(): GuestTransport {
      return {
        async connect(code) {
          const accept = hosts.get(code);
          if (!accept) throw new TransportError("unreachable", "No such room");
          const guestEnd = new MemoryLink();
          const hostEnd = new MemoryLink();
          guestEnd.peer = hostEnd;
          hostEnd.peer = guestEnd;
          live.add(guestEnd);
          live.add(hostEnd);
          queueMicrotask(() => accept(hostEnd));
          return guestEnd;
        },
      };
    },
    /** Test helper: abruptly drop every connection (simulates a network blip). */
    dropAll() {
      for (const l of Array.from(live)) l.close();
    },
    hasRoom: (code: string) => hosts.has(code),
  };
}
