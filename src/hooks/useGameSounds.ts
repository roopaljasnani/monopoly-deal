import { useEffect, useRef } from "react";
import { playSound } from "../audio/sound";
import type { GameState } from "../game/types/game.types";

const SOUND_FOR = {
  draw: "draw",
  bank: "bank",
  property: "play",
  action: "play",
  payment: "coin",
  cancel: "no",
  turn: "turn",
} as const;

/**
 * Sounds follow the event log, so a human's move, the computer's and a remote player's all sound the same.
 * "win" plays on the game-over screen and "info" (reshuffles, discards) stays quiet.
 */
export function useGameSounds(game: GameState | null): void {
  const lastSeq = useRef<number>(game?.history.at(-1)?.seq ?? 0);
  useEffect(() => {
    const ev = game?.history.at(-1);
    if (!ev || ev.seq === lastSeq.current) return;
    lastSeq.current = ev.seq;
    const name = SOUND_FOR[ev.kind as keyof typeof SOUND_FOR];
    if (name) playSound(name);
  }, [game?.history]);
}
