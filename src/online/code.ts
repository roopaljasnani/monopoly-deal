/** Room codes avoid look-alike characters (no 0/O, 1/I/L) so they are easy to read out loud. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

export function generateRoomCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return code;
}

/** Tidies what a person typed: upper-case, with spaces, dashes and anything outside the alphabet removed. */
export function normalizeCode(input: string): string {
  return [...input.toUpperCase()]
    .filter((c) => ALPHABET.includes(c))
    .join("")
    .slice(0, CODE_LENGTH);
}

export const isValidCode = (code: string) =>
  code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));

/** The id this room registers under on the signalling service. */
export const peerIdFor = (code: string) => `monopoly-deal-${code}`;

/** Per-device id so a refreshed guest is recognised and gets their seat back. */
export function newClientId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(36).padStart(2, "0")).join("");
}
