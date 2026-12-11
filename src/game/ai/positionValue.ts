import { PROPERTY_GROUPS } from "../cards/propertyGroups";
import type { PropertyColor } from "../types/card.types";
import type { Player, PropertySet, RuleOptions } from "../types/game.types";
import { cleanupSets, completeColors, detachFromTable, isSetComplete } from "../engine/properties";
import { payableTotal } from "../engine/payments";

/**
 * Heuristic worth of a player's property area, on roughly the same scale as M (money).
 * Rewards set progress (quadratically), completion, and distinct completed colours.
 */
export function propertyScore(player: Player, rules: RuleOptions): number {
  const byColor = new Map<PropertyColor, PropertySet[]>();
  for (const set of player.properties) {
    const list = byColor.get(set.color) ?? [];
    list.push(set);
    byColor.set(set.color, list);
  }
  let total = 0;
  for (const [color, sets] of byColor) {
    const group = PROPERTY_GROUPS[color];
    const maxRent = group.rent[group.rent.length - 1] ?? 0;
    const ranked = [...sets].sort((a, b) => b.cards.length - a.cards.length);
    ranked.forEach((set, i) => {
      const p = Math.min(set.cards.length, group.setSize) / group.setSize;
      let v = p * p * (6 + maxRent);
      if (isSetComplete(set, rules)) {
        v += 12;
        if (set.house) v += 3;
        if (set.hotel) v += 4;
      }
      total += i === 0 ? v : v * 0.5;
    });
  }
  const k = completeColors(player, rules).size;
  total += [0, 10, 30, 1000][Math.min(k, 3)] ?? 1000;
  return total;
}

/** How much the player's property score drops if one card is removed from their table. */
export function lossIfRemoved(player: Player, cardId: string, rules: RuleOptions): number {
  const before = propertyScore(player, rules);
  const copy = structuredClone(player);
  detachFromTable(copy, cardId);
  cleanupSets(copy);
  return before - propertyScore(copy, rules);
}

export function assetTotal(player: Player): number {
  return payableTotal(player);
}

/** 0..1 – how close a player is to winning (used to prioritise blocking). */
export function threatLevel(player: Player, rules: RuleOptions): number {
  const k = completeColors(player, rules).size;
  if (k >= 2) return 1;
  if (k === 1) return 0.4;
  return 0.1;
}
