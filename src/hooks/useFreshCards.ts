import { useEffect, useRef } from "react";
import type { Card } from "../game/types/card.types";

/** Ids of hand cards that were not in the hand on the previous render (so they can animate in). */
export function useFreshCards(hand: readonly Card[] | undefined): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const fresh = new Set<string>();
  if (hand && seen.current && seen.current.size > 0) {
    for (const c of hand) if (!seen.current.has(c.id)) fresh.add(c.id);
  }
  useEffect(() => {
    seen.current = new Set(hand?.map((c) => c.id) ?? []);
  });
  return fresh;
}
