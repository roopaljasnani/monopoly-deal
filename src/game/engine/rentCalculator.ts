import { HOTEL_RENT_BONUS, HOUSE_RENT_BONUS, PROPERTY_GROUPS } from "../cards/propertyGroups";
import type { PropertyColor } from "../types/card.types";
import { DEFAULT_RULES, type Player, type PropertySet, type RuleOptions } from "../types/game.types";
import { isSetComplete } from "./properties";

/** Single source of truth for rent. House/Hotel only count while the set is complete. */
export function calculateSetRent(set: PropertySet, rules: RuleOptions = DEFAULT_RULES): number {
  const group = PROPERTY_GROUPS[set.color];
  const count = Math.min(set.cards.length, group.setSize);
  if (count === 0) return 0;
  let rent = group.rent[count - 1] ?? 0;
  if (isSetComplete(set, rules)) {
    if (set.house) rent += HOUSE_RENT_BONUS;
    if (set.hotel) rent += HOTEL_RENT_BONUS;
  }
  return rent;
}

/** Rent for a colour. With several sets of one colour the most valuable set is charged. */
export function calculateRent(player: Player, color: PropertyColor, rules: RuleOptions = DEFAULT_RULES): number {
  let best = 0;
  for (const set of player.properties) {
    if (set.color !== color) continue;
    best = Math.max(best, calculateSetRent(set, rules));
  }
  return best;
}

/** Rent multiplied by 2 for every Double the Rent played with the Rent card. */
export function applyDoubles(rent: number, doubles: number): number {
  return rent * 2 ** doubles;
}
