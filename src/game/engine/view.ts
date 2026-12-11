import type { Card } from "../types/card.types";
import type { GameState } from "../types/game.types";

const hiddenCard = (i: number): Card => ({
  id: `hidden-${i}`,
  definitionId: "hidden",
  type: "hidden",
  name: "Hidden card",
  value: 0,
});

/**
 * Returns a copy of the game as `viewerId` is allowed to see it: every other player's hand and
 * the draw pile are replaced by anonymous placeholders (the counts survive), and the RNG state is
 * wiped so the future of the deck can't be predicted. The AI only ever receives this view.
 */
export function redactForPlayer(state: GameState, viewerId: string): GameState {
  const copy = structuredClone(state);
  copy.rngState = 0;
  copy.drawPile = copy.drawPile.map((_, i) => hiddenCard(i));
  for (const p of copy.players) {
    if (p.id !== viewerId) p.hand = p.hand.map((_, i) => hiddenCard(i));
  }
  return copy;
}
