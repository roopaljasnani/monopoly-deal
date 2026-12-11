import { useSettings } from "../store/settingsStore";

/** Tiny WebAudio synth – no audio files to ship, and it respects the mute setting. */
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", vol = 0.08) {
  const c = context();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t0 = c.currentTime + start;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export type SoundName = "draw" | "play" | "bank" | "coin" | "no" | "turn" | "win" | "error" | "click";

const PATTERNS: Record<SoundName, () => void> = {
  click: () => tone(520, 0, 0.05, "square", 0.03),
  draw: () => {
    tone(330, 0, 0.07, "triangle");
    tone(440, 0.05, 0.07, "triangle");
  },
  play: () => {
    tone(392, 0, 0.09);
    tone(523, 0.07, 0.12);
  },
  bank: () => {
    tone(660, 0, 0.07, "sine", 0.1);
    tone(880, 0.07, 0.14, "sine", 0.1);
  },
  coin: () => {
    tone(988, 0, 0.06, "square", 0.04);
    tone(1319, 0.06, 0.16, "square", 0.04);
  },
  no: () => {
    tone(220, 0, 0.14, "sawtooth", 0.06);
    tone(165, 0.1, 0.22, "sawtooth", 0.06);
  },
  turn: () => {
    tone(494, 0, 0.1);
    tone(659, 0.1, 0.16);
  },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.28, "triangle", 0.1)),
  error: () => tone(150, 0, 0.18, "square", 0.05),
};

export function playSound(name: SoundName): void {
  if (!useSettings.getState().soundEnabled) return;
  try {
    PATTERNS[name]();
  } catch {
    /* audio is a nicety – never let it break the game */
  }
}
