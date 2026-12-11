import type { Card, CardDefinition } from "../types/card.types";
import { CARD_DEFINITIONS } from "./cardDefinitions";

export function cardFromDefinition(def: CardDefinition, copy: number): Card {
  const card: Card = {
    id: `${def.id}#${copy}`,
    definitionId: def.id,
    type: def.type,
    name: def.name,
    value: def.value,
  };
  if (def.colors) card.colors = [...def.colors];
  if (def.anyColor) card.anyColor = true;
  if (def.actionType) card.actionType = def.actionType;
  return card;
}

/** Creates the full, unshuffled 106-card playable deck. Every card has a unique runtime id. */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (const def of CARD_DEFINITIONS) {
    for (let copy = 1; copy <= def.count; copy++) cards.push(cardFromDefinition(def, copy));
  }
  return cards;
}
