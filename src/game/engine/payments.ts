import type { Card, PropertyColor } from "../types/card.types";
import type { GameState, Player } from "../types/game.types";
import { rule } from "./errors";
import { cleanupSets, detachFromTable, locateOnTable, receiveCard, tableCards } from "./properties";

/**
 * Cards a debtor may pay with: their bank, their properties and any Houses/Hotels on the table.
 * Cards in hand are never payable.
 */
export function payableCards(player: Player): Card[] {
  return tableCards(player);
}

export function payableTotal(player: Player): number {
  return payableCards(player).reduce((sum, c) => sum + c.value, 0);
}

export function validatePayment(player: Player, cardIds: string[], amount: number): void {
  rule(new Set(cardIds).size === cardIds.length, "Each card can only be used once");
  let total = 0;
  for (const id of cardIds) {
    const loc = locateOnTable(player, id);
    rule(loc, "You can only pay with cards from your bank or properties");
    if (loc.where === "house") {
      rule(
        !loc.set?.hotel || cardIds.includes(loc.set.hotel.id),
        "A Hotel must be paid before the House beneath it",
      );
    }
    total += loc.card.value;
  }
  const everything = cardIds.length === payableCards(player).length;
  rule(total >= amount || everything, `You must pay at least M${amount} (or everything you own)`);
}

/**
 * Actual card transfer – every card keeps its identity. Properties join the receiver's property
 * area (keeping their current colour), money goes to their bank. Houses/Hotels, which can't
 * stand on their own, are banked by the receiver at face value.
 */
export function transferCards(s: GameState, from: Player, to: Player, cardIds: string[]): Card[] {
  const details: { card: Card; color?: PropertyColor; building: boolean }[] = [];
  for (const id of cardIds) {
    const loc = detachFromTable(from, id);
    rule(loc, "Card not found");
    details.push({
      card: loc.card,
      color: loc.set?.color,
      building: loc.where === "house" || loc.where === "hotel",
    });
  }
  cleanupSets(from);
  for (const d of details) {
    if (d.building) to.bank.push(d.card);
    else receiveCard(s, to, d.card, d.color);
  }
  return details.map((d) => d.card);
}
