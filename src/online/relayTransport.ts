import { connectMqtt, type RelayBus } from "./mqttSocket";
import { TransportError, type GuestTransport, type HostTransport, type Link } from "./transport";

/**
 * Online play forwards messages through public MQTT-over-websocket brokers instead of a direct WebRTC
 * connection (direct connections stall on many home and mobile networks without a TURN server).
 *
 * Security model – the broker is treated as hostile and is only ever a dumb forwarder:
 *  - The room code is the shared secret (think "private room password"). Topic names and the handshake key are
 *    both derived from it with a slow PBKDF2, so reading topic names off the broker does not hand over the code:
 *    recovering one means grinding through the whole code space at ~150k hash iterations per guess.
 *  - A guest and the host agree a fresh AES key with ephemeral ECDH. Both handshake messages carry an HMAC keyed
 *    from the room code over the whole transcript, so someone who does not know the code can neither join the
 *    room (host drops forged `open`s before doing any expensive work) nor pose as the host (guest rejects a
 *    forged `accept`) – i.e. no man-in-the-middle.
 *  - Game traffic is AES-GCM encrypted, bound to its channel, and carries a strictly increasing counter, so a
 *    captured message cannot be replayed. Messages are processed in arrival order.
 *  - The host listens on every configured broker at once and answers on the broker a guest used; a guest tries
 *    all brokers in parallel and keeps the first that answers, so one broker being down is not fatal.
 *  Anyone who learns the code can still ask to join the lobby (the host sees and can remove every joiner, and a
 *  started game accepts no new players), exactly like a private room. Longer codes and rotating them make
 *  that harder; they are not a substitute for sharing the code only with friends.
 */

/** Public brokers tried by default. `VITE_RELAY_URL` (comma separated) is tried first. */
export const DEFAULT_BROKERS = ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"];

const ANSWER_MS = 12_000;
const TOPIC_PREFIX = "monopolydeal/v2";
const MAX_LINKS = 16;
const OPEN_WINDOW_MS = 10_000;
const MAX_OPENS_PER_WINDOW = 24;
const PBKDF2_ITERATIONS = 150_000;

type Connect = () => Promise<RelayBus>;

interface OpenMsg {
  t: "open";
  ch: string;
  pub: string;
  mac: string;
}
interface AcceptMsg {
  t: "accept";
  ch: string;
  pub: string;
  mac: string;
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

/* ------------------------------------------------------------------------------------------------ */
/* encoding helpers                                                                                  */
/* ------------------------------------------------------------------------------------------------ */

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x2000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function channelId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return toHex(bytes).slice(0, 16);
}

const CHANNEL_RE = /^[a-f0-9]{8,24}$/;

function parseWire(raw: string): Wire | null {
  try {
    const v = JSON.parse(raw) as Partial<Wire> & Record<string, unknown>;
    if (!v || typeof v !== "object" || typeof v.ch !== "string") return null;
    if (v.t === "open" && typeof v.pub === "string" && typeof v.mac === "string") {
      return { t: "open", ch: v.ch, pub: v.pub, mac: v.mac };
    }
    if (v.t === "accept" && typeof v.pub === "string" && typeof v.mac === "string") {
      return { t: "accept", ch: v.ch, pub: v.pub, mac: v.mac };
    }
    if (v.t === "data" && typeof v.iv === "string" && typeof v.ct === "string") {
      return { t: "data", ch: v.ch, iv: v.iv, ct: v.ct };
    }
    return null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------------------------------ */
/* crypto                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

/** Everything derived from the room code. Computed once per room / join. */
export interface RoomSecrets {
  hostTopic: string;
  guestTopic: (ch: string) => string;
  mac: (parts: string[]) => Promise<string>;
  verify: (parts: string[], mac: string) => Promise<boolean>;
}

export async function roomSecrets(code: string): Promise<RoomSecrets> {
  const base = await crypto.subtle.importKey("raw", encoder.encode(code), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS, salt: encoder.encode("monopoly-deal/v2/room") },
      base,
      512,
    ),
  );
  // first half names the topics, second half keys the handshake MAC – neither reveals the other
  const root = `${TOPIC_PREFIX}/${toHex(bits.subarray(0, 12))}`;
  const key = await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
  const data = (parts: string[]) => encoder.encode(parts.join("|"));
  return {
    hostTopic: `${root}/h`,
    guestTopic: (ch) => `${root}/g/${ch}`,
    mac: async (parts) => bytesToB64(new Uint8Array(await crypto.subtle.sign("HMAC", key, data(parts)))),
    verify: async (parts, mac) => {
      try {
        return await crypto.subtle.verify("HMAC", key, b64ToBytes(mac), data(parts));
      } catch {
        return false;
      }
    },
  };
}

async function makePair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
}

async function exportPub(key: CryptoKey): Promise<string> {
  return bytesToB64(new Uint8Array(await crypto.subtle.exportKey("raw", key)));
}

async function importPub(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", b64ToBytes(b64), { name: "ECDH", namedCurve: "P-256" }, true, []);
}

async function deriveAes(mine: CryptoKey, theirs: CryptoKey): Promise<CryptoKey> {
  return crypto.subtle.deriveKey({ name: "ECDH", public: theirs }, mine, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

interface Sealed {
  n: number;
  m: unknown;
}

async function seal(key: CryptoKey, ch: string, payload: Sealed): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(ch) },
    key,
    encoder.encode(JSON.stringify(payload)),
  );
  return { iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
}

async function unseal(key: CryptoKey, ch: string, iv: string, ct: string): Promise<Sealed | null> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(iv), additionalData: encoder.encode(ch) },
      key,
      b64ToBytes(ct),
    );
    const v = JSON.parse(decoder.decode(plain)) as Sealed;
    return typeof v?.n === "number" ? v : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------------------------------ */
/* an encrypted link over one channel                                                                */
/* ------------------------------------------------------------------------------------------------ */

interface LiveLink extends Link {
  receive(iv: string, ct: string): Promise<void>;
  shutdown(): void;
}

const BYE = "__bye__";

function createLink(
  id: string,
  key: CryptoKey,
  publish: (iv: string, ct: string) => void,
  afterClose?: () => void,
): LiveLink {
  let msgCb: ((m: unknown) => void) | null = null;
  const closeCbs: (() => void)[] = [];
  const buffered: unknown[] = [];
  let closed = false;
  let tail = Promise.resolve();
  let rxTail = Promise.resolve();
  let tx = 0;
  let rx = 0;
  const notifyClosed = () => {
    for (const cb of closeCbs) cb();
  };
  const fireClose = () => {
    if (closed) return;
    closed = true;
    notifyClosed();
  };
  const enqueue = (msg: unknown) => {
    tail = tail.then(async () => {
      tx += 1;
      const sealed = await seal(key, id, { n: tx, m: msg });
      publish(sealed.iv, sealed.ct);
    });
    return tail;
  };
  return {
    id,
    send(msg) {
      if (closed) return;
      // Already-queued messages still go out after close(), so a farewell is not dropped.
      enqueue(msg).catch(() => fireClose());
    },
    close() {
      if (closed) return;
      closed = true;
      enqueue(BYE)
        .catch(() => {})
        .finally(() => {
          notifyClosed();
          afterClose?.();
        });
    },
    onMessage(cb) {
      msgCb = cb;
      while (buffered.length) cb(buffered.shift());
    },
    onClose(cb) {
      closeCbs.push(cb);
      if (closed) cb();
    },
    receive(iv, ct) {
      // Decrypt strictly in arrival order: WebCrypto may finish a small message before a big earlier one, and
      // an out-of-order counter would then be mistaken for a replay and dropped.
      rxTail = rxTail.then(async () => {
        if (closed) return;
        const sealed = await unseal(key, id, iv, ct);
        if (!sealed || sealed.n <= rx) return; // forged, damaged or replayed
        rx = sealed.n;
        if (sealed.m === BYE) {
          fireClose();
          return;
        }
        if (msgCb) msgCb(sealed.m);
        else buffered.push(sealed.m);
      });
      return rxTail;
    },
    shutdown() {
      fireClose();
    },
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* brokers                                                                                           */
/* ------------------------------------------------------------------------------------------------ */

const NETWORK_MESSAGE = "Couldn't reach the connection service – check your internet";

/** One connector per configured broker. */
export function brokerConnectors(): Connect[] {
  const env = import.meta.env as Record<string, string | undefined>;
  const custom = (env.VITE_RELAY_URL ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  const urls = [...custom, ...DEFAULT_BROKERS.filter((u) => !custom.includes(u))];
  return urls.map((url) => () => connectMqtt(url));
}

const asList = (c: Connect | Connect[]): Connect[] => (Array.isArray(c) ? c : [c]);

/* ------------------------------------------------------------------------------------------------ */
/* host                                                                                              */
/* ------------------------------------------------------------------------------------------------ */

interface Entry {
  connect: Connect;
  bus: RelayBus | null;
  retry: ReturnType<typeof setTimeout> | null;
  attempt: number;
}

export function createRelayHost(connects: Connect | Connect[] = brokerConnectors()): HostTransport {
  const entries: Entry[] = asList(connects).map((connect) => ({ connect, bus: null, retry: null, attempt: 0 }));
  const links = new Map<string, { link: LiveLink; entry: Entry }>();
  let stopped = false;
  let secrets: RoomSecrets | null = null;
  let onLink: ((link: Link) => void) | null = null;
  const recentOpens: number[] = [];

  const allowOpen = (): boolean => {
    const now = Date.now();
    while (recentOpens.length && now - recentOpens[0]! > OPEN_WINDOW_MS) recentOpens.shift();
    if (recentOpens.length >= MAX_OPENS_PER_WINDOW) return false;
    recentOpens.push(now);
    return true;
  };

  async function acceptGuest(msg: OpenMsg, entry: Entry): Promise<void> {
    if (!secrets || stopped || links.has(msg.ch)) return;
    // Cheap checks first: a guest that doesn't know the room code never costs us a key exchange.
    if (!(await secrets.verify(["open", msg.ch, msg.pub], msg.mac))) return;
    // Only opens that prove they know the room code count against the rate limit, so junk can't use it up.
    if (stopped || links.has(msg.ch) || links.size >= MAX_LINKS || !allowOpen()) return;
    let pair: CryptoKeyPair;
    let aes: CryptoKey;
    try {
      pair = await makePair();
      aes = await deriveAes(pair.privateKey, await importPub(msg.pub));
    } catch {
      return;
    }
    if (stopped || links.has(msg.ch)) return;
    const topic = secrets.guestTopic(msg.ch);
    const link = createLink(msg.ch, aes, (iv, ct) =>
      entry.bus?.publish(topic, JSON.stringify({ t: "data", ch: msg.ch, iv, ct } satisfies DataMsg)),
    );
    links.set(msg.ch, { link, entry });
    link.onClose(() => links.delete(msg.ch));
    onLink?.(link);
    const pub = await exportPub(pair.publicKey);
    const mac = await secrets.mac(["accept", msg.ch, msg.pub, pub]);
    if (stopped) return;
    entry.bus?.publish(topic, JSON.stringify({ t: "accept", ch: msg.ch, pub, mac } satisfies AcceptMsg));
  }

  const onRaw = (raw: string, entry: Entry) => {
    const msg = parseWire(raw);
    if (!msg || msg.t === "accept" || !CHANNEL_RE.test(msg.ch)) return;
    if (msg.t === "data") {
      const live = links.get(msg.ch);
      // A link answers on the broker it arrived on; ignore copies that arrive through another one.
      if (live && live.entry === entry) void live.link.receive(msg.iv, msg.ct);
      return;
    }
    if (links.has(msg.ch)) return;
    void acceptGuest(msg, entry);
  };

  async function attach(entry: Entry): Promise<void> {
    const bus = await entry.connect();
    try {
      await bus.subscribe(secrets!.hostTopic, (raw) => onRaw(raw, entry));
    } catch (e) {
      bus.close();
      throw e;
    }
    if (stopped) {
      bus.close();
      return;
    }
    entry.bus = bus;
    entry.attempt = 0;
    bus.onDown(() => {
      if (entry.bus === bus) entry.bus = null;
      scheduleReattach(entry);
    });
  }

  function scheduleReattach(entry: Entry): void {
    if (stopped || entry.retry) return;
    const delay = Math.min(1000 * 2 ** entry.attempt, 20_000);
    entry.attempt += 1;
    entry.retry = setTimeout(() => {
      entry.retry = null;
      attach(entry).catch(() => scheduleReattach(entry));
    }, delay);
  }

  return {
    async listen(code, accept) {
      secrets = await roomSecrets(code);
      onLink = accept;
      // Open as soon as ONE broker is listening; the others keep connecting in the background (and keep
      // retrying if they fail), so a slow or blocked broker never delays creating the room.
      await new Promise<void>((resolve, reject) => {
        let failed = 0;
        let settled = false;
        for (const entry of entries) {
          attach(entry).then(
            () => {
              if (settled) return;
              settled = true;
              resolve();
            },
            () => {
              failed += 1;
              if (failed < entries.length) return scheduleReattach(entry);
              if (settled) return scheduleReattach(entry);
              settled = true;
              stopped = true;
              for (const e of entries) if (e.retry) clearTimeout(e.retry);
              reject(new TransportError("network", NETWORK_MESSAGE));
            },
          );
        }
      });
    },
    close() {
      stopped = true;
      for (const { link } of links.values()) link.shutdown();
      links.clear();
      for (const entry of entries) {
        if (entry.retry) clearTimeout(entry.retry);
        const current = entry.bus;
        entry.bus = null;
        // Leave the socket up briefly so a farewell queued just before close still gets out.
        if (current) setTimeout(() => current.close(), 300);
      }
    },
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* guest                                                                                             */
/* ------------------------------------------------------------------------------------------------ */

/** Lets the first broker to answer stop the others. */
interface Cancel {
  cancelled: boolean;
  aborts: (() => void)[];
}

export interface RelayGuestOptions {
  /** How long to wait for the host before giving up (ms). */
  answerMs?: number;
}

export function createRelayGuest(
  connects: Connect | Connect[] = brokerConnectors(),
  options: RelayGuestOptions = {},
): GuestTransport {
  const answerMs = options.answerMs ?? ANSWER_MS;
  const list = asList(connects);

  /** One attempt through one broker. Resolves with a link, rejects if this broker doesn't work out. */
  async function attempt(connect: Connect, secrets: RoomSecrets, signal: Cancel) {
    const ch = channelId();
    const bus = await connect();
    let settled = false;
    const cleanup = () => {
      if (!settled) bus.close();
    };
    const lost = () => new TransportError("other", "Another connection won");
    try {
      // Every await below is a chance for another broker to have won already: never go on to announce
      // ourselves to the host (it would keep a ghost link for us) or leave a socket open.
      if (signal.cancelled) throw lost();
      const pair = await makePair();
      const pub = await exportPub(pair.publicKey);
      if (signal.cancelled) throw lost();
      const early: DataMsg[] = [];
      let link: LiveLink | null = null;
      const result = new Promise<Link>((resolve, reject) => {
        signal.aborts.push(() => {
          if (settled) return;
          bus.close();
          reject(lost());
        });
        if (signal.cancelled) return reject(lost());
        const onAccept = async (msg: AcceptMsg) => {
          if (link || signal.cancelled) return;
          if (!(await secrets.verify(["accept", ch, pub, msg.pub], msg.mac))) return; // forged: keep waiting
          try {
            const aes = await deriveAes(pair.privateKey, await importPub(msg.pub));
            const live = createLink(
              ch,
              aes,
              (iv, ct) => bus.publish(secrets.hostTopic, JSON.stringify({ t: "data", ch, iv, ct } satisfies DataMsg)),
              () => setTimeout(() => bus.close(), 50),
            );
            link = live;
            settled = true;
            for (const queued of early) void live.receive(queued.iv, queued.ct);
            resolve(live);
          } catch {
            reject(new TransportError("other", "Couldn't secure the connection. Try joining again."));
          }
        };
        bus
          .subscribe(secrets.guestTopic(ch), (raw) => {
            const msg = parseWire(raw);
            if (!msg || msg.ch !== ch) return;
            if (msg.t === "accept") void onAccept(msg);
            else if (msg.t === "data") {
              if (link) void link.receive(msg.iv, msg.ct);
              else early.push(msg);
            }
          })
          .then(async () => {
            bus.onDown(() => {
              if (!settled) reject(new TransportError("network", NETWORK_MESSAGE));
              else link?.shutdown();
            });
            const mac = await secrets.mac(["open", ch, pub]);
            if (signal.cancelled) return;
            bus.publish(secrets.hostTopic, JSON.stringify({ t: "open", ch, pub, mac } satisfies OpenMsg));
          })
          .catch((e: unknown) =>
            reject(e instanceof TransportError ? e : new TransportError("network", NETWORK_MESSAGE)),
          );
      });
      const live = await result;
      if (signal.cancelled) {
        live.close();
        throw new TransportError("other", "Another connection won");
      }
      return live;
    } catch (e) {
      cleanup();
      throw e;
    }
  }

  return {
    async connect(code) {
      const secrets = await roomSecrets(code);
      return new Promise<Link>((resolve, reject) => {
        const signal: Cancel = { cancelled: false, aborts: [] };
        const cancelAll = () => {
          signal.cancelled = true;
          for (const abort of signal.aborts) abort();
        };
        let pending = list.length;
        let failure: TransportError | null = null;
        let done = false;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          cancelAll();
          reject(
            failure ?? new TransportError("timeout", "The host didn't answer – is the code right and the host online?"),
          );
        }, answerMs);
        for (const connect of list) {
          attempt(connect, secrets, signal).then(
            (link) => {
              if (done) return link.close();
              done = true;
              clearTimeout(timer);
              cancelAll(); // the other brokers give up and close their sockets
              resolve(link);
            },
            (e: unknown) => {
              failure ??= e instanceof TransportError ? e : new TransportError("network", NETWORK_MESSAGE);
              pending -= 1;
              if (pending === 0 && !done) {
                done = true;
                clearTimeout(timer);
                reject(failure);
              }
            },
          );
        }
      });
    },
  };
}
