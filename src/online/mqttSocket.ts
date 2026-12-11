/**
 * A small MQTT 3.1.1 client over a WebSocket. Just enough for one shared inbox per room:
 * connect, subscribe, publish, and notice when the socket drops. QoS 0 is enough because the
 * socket itself is ordered and reliable; the broker is only a forwarder.
 */

export interface RelayBus {
  subscribe(topic: string, cb: (data: string) => void): Promise<void>;
  publish(topic: string, data: string): void;
  /** Fires once if the socket closes on its own. */
  onDown(cb: () => void): void;
  close(): void;
}

const CONNECT_MS = 8_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeLength(n: number): number[] {
  const out: number[] = [];
  do {
    let digit = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) digit |= 0x80;
    out.push(digit);
  } while (n > 0);
  return out;
}

function utf8Field(text: string): Uint8Array {
  const bytes = encoder.encode(text);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = bytes.length >> 8;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function packet(type: number, body: Uint8Array): Uint8Array {
  const len = encodeLength(body.length);
  const out = new Uint8Array(1 + len.length + body.length);
  out[0] = type;
  out.set(len, 1);
  out.set(body, 1 + len.length);
  return out;
}

/** A copy backed by a plain ArrayBuffer, which WebSocket.send and the DOM lib require. */
function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(a.length + b.length));
  out.set(a);
  out.set(b, a.length);
  return out;
}

function clientId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `md${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Splits a byte stream into whole MQTT packets. `rest` is the incomplete tail. */
function takePackets(buf: Uint8Array): { packets: Uint8Array[]; rest: Uint8Array } {
  const packets: Uint8Array[] = [];
  let i = 0;
  while (i < buf.length) {
    if (i + 2 > buf.length) break;
    let value = 0;
    let multiplier = 1;
    let pos = i + 1;
    let used = 0;
    let byte = 0;
    do {
      if (pos >= buf.length) return { packets, rest: buf.subarray(i) };
      byte = buf[pos++]!;
      value += (byte & 127) * multiplier;
      multiplier *= 128;
      used += 1;
      if (used > 4) throw new Error("Bad MQTT packet length");
    } while (byte & 128);
    if (pos + value > buf.length) return { packets, rest: buf.subarray(i) };
    packets.push(buf.subarray(i, pos + value));
    i = pos + value;
  }
  return { packets, rest: buf.subarray(i) };
}

function bodyOf(pkt: Uint8Array): Uint8Array {
  let pos = 1;
  let byte = 0;
  do {
    byte = pkt[pos++]!;
  } while (byte & 128);
  return pkt.subarray(pos);
}

function readUtf(bytes: Uint8Array, at: number): { text: string; next: number } {
  const len = ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
  const start = at + 2;
  return { text: decoder.decode(bytes.subarray(start, start + len)), next: start + len };
}

export function connectMqtt(url: string): Promise<RelayBus> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let closed = false;
    let downCb: (() => void) | null = null;
    let ping: ReturnType<typeof setInterval> | null = null;
    const fail = (e: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ping) clearInterval(ping);
      try {
        socket.close();
      } catch {
        /* not open yet */
      }
      reject(e);
    };
    const timer = setTimeout(() => fail(new Error("The connection service didn't answer")), CONNECT_MS);
    let socket: WebSocket;
    try {
      socket = new WebSocket(url, "mqtt"); // the MQTT-over-WebSocket subprotocol: strict brokers refuse the upgrade without it
    } catch (e) {
      clearTimeout(timer);
      reject(e instanceof Error ? e : new Error("Couldn't open a connection"));
      return;
    }
    socket.binaryType = "arraybuffer";

    const subs = new Map<string, (data: string) => void>();
    const pendingSubs = new Map<number, { topic: string; ok: () => void; bad: (e: Error) => void }>();
    let nextId = 1;
    let incoming: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));

    const send = (bytes: Uint8Array) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(own(bytes));
    };

    const onPacket = (pkt: Uint8Array) => {
      const type = pkt[0]! >> 4;
      const body = bodyOf(pkt);
      if (type === 2) {
        // CONNACK
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (body[1] !== 0) {
          socket.close();
          reject(new Error("The connection service refused the connection"));
          return;
        }
        resolve(bus);
        return;
      }
      if (type === 3) {
        // PUBLISH
        const topic = readUtf(body, 0);
        const qos = (pkt[0]! >> 1) & 0x03;
        let at = topic.next;
        if (qos > 0) {
          const id = ((body[at] ?? 0) << 8) | (body[at + 1] ?? 0);
          at += 2;
          send(new Uint8Array([0x40, 0x02, id >> 8, id & 0xff]));
        }
        const payload = decoder.decode(body.subarray(at));
        subs.get(topic.text)?.(payload);
        return;
      }
      if (type === 9) {
        // SUBACK
        const id = ((body[0] ?? 0) << 8) | (body[1] ?? 0);
        const wait = pendingSubs.get(id);
        pendingSubs.delete(id);
        if (!wait) return;
        if ((body[2] ?? 0x80) === 0x80) wait.bad(new Error("Couldn't subscribe to the room"));
        else wait.ok();
      }
    };

    socket.onmessage = (ev) => {
      const chunk = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : null;
      if (!chunk) return;
      incoming = concat(incoming, chunk);
      let taken: { packets: Uint8Array[]; rest: Uint8Array };
      try {
        taken = takePackets(incoming);
      } catch (e) {
        fail(e instanceof Error ? e : new Error("Connection problem"));
        return;
      }
      incoming = own(taken.rest);
      for (const pkt of taken.packets) onPacket(pkt);
    };
    socket.onerror = () => fail(new Error("Couldn't reach the connection service"));
    socket.onclose = () => {
      if (ping) clearInterval(ping);
      if (!settled) fail(new Error("Couldn't reach the connection service"));
      else if (!closed) downCb?.();
    };
    socket.onopen = () => {
      const id = utf8Field(clientId());
      const body = new Uint8Array(6 + 1 + 1 + 2 + id.length);
      body.set(utf8Field("MQTT"), 0);
      body[6] = 4; // protocol level
      body[7] = 0x02; // clean session
      body[8] = 0;
      body[9] = 30; // keepalive seconds
      body.set(id, 10);
      send(packet(0x10, body));
    };

    ping = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) send(new Uint8Array([0xc0, 0x00]));
    }, 15_000);

    const bus: RelayBus = {
      subscribe(topic, cb) {
        subs.set(topic, cb);
        const id = nextId;
        nextId = nextId === 65535 ? 1 : nextId + 1;
        return new Promise<void>((ok, bad) => {
          pendingSubs.set(id, { topic, ok, bad });
          const field = utf8Field(topic);
          const body = new Uint8Array(2 + field.length + 1);
          body[0] = id >> 8;
          body[1] = id & 0xff;
          body.set(field, 2);
          body[body.length - 1] = 0; // QoS 0
          send(packet(0x82, body));
          setTimeout(() => {
            if (!pendingSubs.has(id)) return;
            pendingSubs.delete(id);
            bad(new Error("Couldn't subscribe to the room"));
          }, CONNECT_MS);
        });
      },
      publish(topic, data) {
        const field = utf8Field(topic);
        const payload = encoder.encode(data);
        const body = new Uint8Array(field.length + payload.length);
        body.set(field, 0);
        body.set(payload, field.length);
        send(packet(0x30, body));
      },
      onDown(cb) {
        downCb = cb;
      },
      close() {
        closed = true;
        if (ping) clearInterval(ping);
        clearTimeout(timer);
        try {
          if (socket.readyState === WebSocket.OPEN) send(new Uint8Array([0xe0, 0x00]));
          socket.close();
        } catch {
          /* already gone */
        }
      },
    };
  });
}
