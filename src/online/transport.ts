/**
 * The only thing the online game needs from the network: reliable, ordered JSON messages between
 * the host and each guest. Keeping it this small means the relay (an encrypted websocket forwarder today)
 * can be swapped without touching the game, lobby or UI code.
 */
export interface Link {
  /** Unique id of this connection (changes when a guest reconnects). */
  readonly id: string;
  send(msg: unknown): void;
  close(): void;
  onMessage(cb: (msg: unknown) => void): void;
  onClose(cb: () => void): void;
}

export type TransportErrorKind = "taken" | "unreachable" | "network" | "timeout" | "other";

export class TransportError extends Error {
  constructor(
    public readonly kind: TransportErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "TransportError";
  }
}

export interface HostTransport {
  /** Registers `code` and starts accepting guests. Rejects with kind "taken" if the code is in use. */
  listen(code: string, onLink: (link: Link) => void): Promise<void>;
  close(): void;
}

export interface GuestTransport {
  /** Opens a link to the room. Rejects with "unreachable" if there is no such room. */
  connect(code: string): Promise<Link>;
}
