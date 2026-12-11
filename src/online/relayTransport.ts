import { connectMqtt, type RelayBus } from "./mqttSocket";
import { TransportError, type GuestTransport, type HostTransport, type Link } from "./transport";

/**
 * Online play forwards messages through a public websocket relay instead of a direct WebRTC
 * connection. Direct connections stall on a lot of home and mobile networks (the guest sits on
 * "Joining…" and the host never sees them) because there is no working TURN server to fall back on.
 *
 * Each guest agrees an AES key with the host (ECDH). The relay only ever forwards ciphertext, so it
 * cannot read hands, and neither can another player in the room.
 */

const BROKERS = ["wss://broker.hivemq.com:8884/mqtt"];
const ANSWER_MS = 12_000;

type Connect = () => Promise<RelayBus>;

interface OpenMsg {
  t: "open";
  ch: string;
  pub: string;
}
interface AcceptMsg {
  t: "accept";
  pub: string;
}
interface DataMsg {
  t: "data";
  ch: string;
  iv: string;
  ct: string;
}
type Wire = OpenMsg | AcceptMsg | DataMsg;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function channelId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return [...bytes].map((b) => b.toString(36).padStart(2, "0")).join("").replace(/[^a-z0-9]/g, "x").slice(0, 16);
}

function hostTopic(code: string): string {
  return `monopolydeal/${code}/h`;
}
function guestTopic(code: string, ch: string): string {
  return `monopolydeal/${code}/g/${ch}`;
}

function parseWire(raw: string): Wire | null {
  try {
    const v = JSON.parse(raw) as Partial<Wire>;
    if (!v || typeof v !== "object" || !("t" in v)) return null;
    if (v.t === "open" && typeof v.ch === "string" && typeof v.pub === "string") return { t: "open", ch: v.ch, pub: v.pub };
    if (v.t === "accept" && typeof v.pub === "string") return { t: "accept", pub: v.pub };
    if (v.t === "data" && typeof v.ch === "string" && typeof v.iv === "string" && typeof v.ct === "string") return { t: "data", ch: v.ch, iv: v.iv, ct: v.ct };
    return null;
  } catch {
    return null;
  }
}

async function makePair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
}

async function exportPub(key: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey("raw", key);
  return bytesToB64(new Uint8Array(raw));
}

async function importPub(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", b64ToBytes(b64), { name: "ECDH", namedCurve: "P-256" }, true, []);
}

async function deriveAes(mine: CryptoKey, theirs: CryptoKey): Promise<CryptoKey> {
  return crypto.subtle.deriveKey({ name: "ECDH", public: theirs }, mine, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function seal(key: CryptoKey, msg: unknown): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(msg)));
  return { iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
}

async function unseal(key: CryptoKey, iv: string, ct: string): Promise<unknown> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(iv) }, key, b64ToBytes(ct));
  return JSON.parse(decoder.decode(plain));
}

interface LiveLink extends Link {
  receive(iv: string, ct: string): Promise<void>;
  shutdown(): void;
}

function createLink(id: string, key: CryptoKey, publish: (iv: string, ct: string) => void, afterClose?: () => void): LiveLink {
  let msgCb: ((m: unknown) => void) | null = null;
  let closeCb: (() => void) | null = null;
  const buffered: unknown[] = [];
  let closed = false;
  let tail = Promise.resolve();
  const fireClose = () => {
    if (closed) return;
    closed = true;
    closeCb?.();
  };
  return {
    id,
    send(msg) {
      if (closed) return;
      // Already-queued messages still go out after close(), so a farewell is not dropped.
      tail = tail
        .then(async () => {
          const sealed = await seal(key, msg);
          publish(sealed.iv, sealed.ct);
        })
        .catch(() => fireClose());
    },
    close() {
      if (closed) return;
      closed = true;
      tail = tail
        .then(async () => {
          const sealed = await seal(key, { bye: true });
          publish(sealed.iv, sealed.ct);
        })
        .catch(() => {})
        .finally(() => {
          closeCb?.();
          afterClose?.();
        });
    },
    onMessage(cb) {
      msgCb = cb;
      while (buffered.length) cb(buffered.shift());
    },
    onClose(cb) {
      closeCb = cb;
      if (closed) cb();
    },
    async receive(iv, ct) {
      if (closed) return;
      let msg: unknown;
      try {
        msg = await unseal(key, iv, ct);
      } catch {
        return;
      }
      if (msg && typeof msg === "object" && (msg as { bye?: boolean }).bye === true) {
        fireClose();
        return;
      }
      if (msgCb) msgCb(msg);
      else buffered.push(msg);
    },
    shutdown() {
      fireClose();
    },
  };
}

async function connectRelay(): Promise<RelayBus> {
  const env = import.meta.env as Record<string, string | undefined>;
  const urls = [env.VITE_RELAY_URL, ...BROKERS].filter((u): u is string => !!u && u.length > 0);
  let last: unknown;
  for (const url of urls) {
    try {
      return await connectMqtt(url);
    } catch (e) {
      last = e;
    }
  }
  throw new TransportError("network", last instanceof Error && last.message ? last.message : "Couldn't reach the connection service – check your internet");
}

export function createRelayHost(connect: Connect = connectRelay): HostTransport {
  let bus: RelayBus | null = null;
  let stopped = false;
  let generation = 0;
  const links = new Map<string, LiveLink>();
  let code = "";
  let onLink: ((link: Link) => void) | null = null;

  const publishTo = (ch: string, iv: string, ct: string) => {
    bus?.publish(guestTopic(code, ch), JSON.stringify({ t: "data", ch, iv, ct } satisfies DataMsg));
  };

  const onRaw = (raw: string) => {
    const msg = parseWire(raw);
    if (!msg || msg.t === "accept") return;
    if (msg.t === "data") {
      void links.get(msg.ch)?.receive(msg.iv, msg.ct);
      return;
    }
    if (links.has(msg.ch) || !/^[a-z0-9]{8,24}$/.test(msg.ch)) return;
    void acceptGuest(msg);
  };

  async function acceptGuest(msg: OpenMsg): Promise<void> {
    if (stopped || links.has(msg.ch)) return;
    let pair: CryptoKeyPair;
    let theirs: CryptoKey;
    let aes: CryptoKey;
    try {
      pair = await makePair();
      theirs = await importPub(msg.pub);
      aes = await deriveAes(pair.privateKey, theirs);
    } catch {
      return;
    }
    if (stopped || links.has(msg.ch)) return;
    const link = createLink(msg.ch, aes, (iv, ct) => publishTo(msg.ch, iv, ct));
    links.set(msg.ch, link);
    onLink?.(link);
    const pub = await exportPub(pair.publicKey);
    if (stopped) return;
    bus?.publish(guestTopic(code, msg.ch), JSON.stringify({ t: "accept", pub } satisfies AcceptMsg));
  }

  async function listenOn(next: RelayBus, gen: number): Promise<void> {
    await next.subscribe(hostTopic(code), onRaw);
    if (stopped || gen !== generation) {
      next.close();
      return;
    }
    bus?.close();
    bus = next;
    next.onDown(() => {
      if (stopped || gen !== generation) return;
      setTimeout(() => {
        if (!stopped) void reconnect();
      }, 1000);
    });
  }

  async function reconnect(): Promise<void> {
    const gen = ++generation;
    try {
      const next = await connect();
      await listenOn(next, gen);
    } catch {
      if (!stopped && gen === generation) for (const link of links.values()) link.shutdown();
    }
  }

  return {
    async listen(roomCode, accept) {
      code = roomCode;
      onLink = accept;
      const gen = ++generation;
      let next: RelayBus;
      try {
        next = await connect();
        await listenOn(next, gen);
      } catch (e) {
        throw e instanceof TransportError ? e : new TransportError("network", "Couldn't reach the connection service – check your internet");
      }
      if (!bus) throw new TransportError("network", "Couldn't reach the connection service – check your internet");
    },
    close() {
      stopped = true;
      generation += 1;
      for (const link of links.values()) link.shutdown();
      links.clear();
      const current = bus;
      // Leave the socket up briefly so a farewell queued just before close still gets out.
      setTimeout(() => {
        if (bus === current) bus = null;
        current?.close();
      }, 300);
    },
  };
}

export function createRelayGuest(connect: Connect = connectRelay): GuestTransport {
  return {
    connect(code) {
      return new Promise<Link>((resolve, reject) => {
        let done = false;
        let bus: RelayBus | null = null;
        const ch = channelId();
        const fail = (e: TransportError) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          bus?.close();
          reject(e);
        };
        const succeed = (link: Link) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(link);
        };
        const timer = setTimeout(() => fail(new TransportError("timeout", "The host didn't answer – is the code right and the host online?")), ANSWER_MS);
        void (async () => {
          let pair: CryptoKeyPair;
          try {
            bus = await connect();
            pair = await makePair();
          } catch (e) {
            fail(e instanceof TransportError ? e : new TransportError("network", "Couldn't reach the connection service – check your internet"));
            return;
          }
          const mine = bus;
          const early: DataMsg[] = [];
          let link: LiveLink | null = null;
          try {
            await mine.subscribe(guestTopic(code, ch), (raw) => {
              const msg = parseWire(raw);
              if (!msg) return;
              if (msg.t === "accept" && !link && !done) {
                void (async () => {
                  try {
                    const theirs = await importPub(msg.pub);
                    const aes = await deriveAes(pair.privateKey, theirs);
                    const live = createLink(
                      ch,
                      aes,
                      (iv, ct) => mine.publish(hostTopic(code), JSON.stringify({ t: "data", ch, iv, ct } satisfies DataMsg)),
                      () => setTimeout(() => mine.close(), 50),
                    );
                    link = live;
                    for (const queued of early) void live.receive(queued.iv, queued.ct);
                    succeed(live);
                  } catch {
                    fail(new TransportError("other", "Couldn't secure the connection. Try joining again."));
                  }
                })();
                return;
              }
              if (msg.t === "data") {
                if (link) void link.receive(msg.iv, msg.ct);
                else early.push(msg);
              }
            });
          } catch (e) {
            fail(e instanceof TransportError ? e : new TransportError("network", "Couldn't reach the connection service – check your internet"));
            return;
          }
          mine.onDown(() => {
            if (!done) fail(new TransportError("network", "Couldn't reach the connection service – check your internet"));
            else link?.shutdown();
          });
          const pub = await exportPub(pair.publicKey);
          if (done) return;
          mine.publish(hostTopic(code), JSON.stringify({ t: "open", ch, pub } satisfies OpenMsg));
        })();
      });
    },
  };
}
