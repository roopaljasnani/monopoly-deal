import { createDeck } from "../../game/cards/deckFactory";
import type { Card } from "../../game/types/card.types";

/** First physical copy of every distinct card (used for galleries and the home-screen fan). */
export function uniqueCards(): { card: Card; count: number }[] {
  const seen = new Map<string, { card: Card; count: number }>();
  for (const c of createDeck()) {
    const e = seen.get(c.definitionId);
    if (e) e.count++;
    else seen.set(c.definitionId, { card: c, count: 1 });
  }
  return [...seen.values()];
}

export function sampleCard(definitionId: string): Card {
  return uniqueCards().find((u) => u.card.definitionId === definitionId)!.card;
}
