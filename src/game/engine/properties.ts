import { PROPERTY_GROUPS, SETS_TO_WIN } from "../cards/propertyGroups";
import type { Card, PropertyColor } from "../types/card.types";
import { DEFAULT_RULES, type GameState, type Player, type PropertySet, type RuleOptions } from "../types/game.types";
import { newId } from "./stateHelpers";

export function requiredCards(color: PropertyColor): number {
  return PROPERTY_GROUPS[color].setSize;
}

export function isSetComplete(set: PropertySet, rules: RuleOptions = DEFAULT_RULES): boolean {
  if (set.cards.length < requiredCards(set.color)) return false;
  if (!rules.wildOnlySetsComplete && set.cards.every((c) => c.type === "property-wild")) return false;
  return true;
}

export function isSetFull(set: PropertySet): boolean {
  return set.cards.length >= requiredCards(set.color);
}

export function completeSets(player: Player, rules: RuleOptions = DEFAULT_RULES): PropertySet[] {
  return player.properties.filter((s) => isSetComplete(s, rules));
}

export function completeColors(player: Player, rules: RuleOptions = DEFAULT_RULES): Set<PropertyColor> {
  return new Set(completeSets(player, rules).map((s) => s.color));
}

export function canRepresent(card: Card, color: PropertyColor): boolean {
  if (card.type === "property") return card.colors?.[0] === color;
  if (card.type === "property-wild") return !!card.anyColor || !!card.colors?.includes(color);
  return false;
}

export function isPropertyCard(card: Card): boolean {
  return card.type === "property" || card.type === "property-wild";
}

/** Total value of every card owned on the table (bank + properties + buildings). */
export function tableCards(player: Player): Card[] {
  const cards: Card[] = [...player.bank];
  for (const set of player.properties) {
    cards.push(...set.cards);
    if (set.house) cards.push(set.house);
    if (set.hotel) cards.push(set.hotel);
  }
  return cards;
}

export interface Located {
  card: Card;
  where: "bank" | "property" | "house" | "hotel";
  set?: PropertySet;
}

export function locateOnTable(player: Player, cardId: string): Located | undefined {
  const b = player.bank.find((c) => c.id === cardId);
  if (b) return { card: b, where: "bank" };
  for (const set of player.properties) {
    const p = set.cards.find((c) => c.id === cardId);
    if (p) return { card: p, where: "property", set };
    if (set.house?.id === cardId) return { card: set.house, where: "house", set };
    if (set.hotel?.id === cardId) return { card: set.hotel, where: "hotel", set };
  }
  return undefined;
}

/** Removes a card from wherever it sits on the table. Call `cleanupSets` afterwards. */
export function detachFromTable(player: Player, cardId: string): Located | undefined {
  const loc = locateOnTable(player, cardId);
  if (!loc) return undefined;
  if (loc.where === "bank") player.bank = player.bank.filter((c) => c.id !== cardId);
  else if (loc.set) {
    if (loc.where === "property") loc.set.cards = loc.set.cards.filter((c) => c.id !== cardId);
    else if (loc.where === "house") delete loc.set.house;
    else delete loc.set.hotel;
  }
  return loc;
}

/** Drops empty sets. Houses/Hotels orphaned by an emptied set fall back into the owner's bank. */
export function cleanupSets(player: Player): void {
  const keep: PropertySet[] = [];
  for (const set of player.properties) {
    if (set.cards.length > 0) {
      keep.push(set);
      continue;
    }
    if (set.house) player.bank.push(set.house);
    if (set.hotel) player.bank.push(set.hotel);
  }
  player.properties = keep;
  normalizeSets(player);
}

/**
 * Keeps each colour in as few sets as possible, with real property cards ahead of Wilds.
 * (Without this a Wild played early would keep a slot in a "full" set and a later real card of
 * the same colour would be stranded in a second set that can never complete.)
 */
export function normalizeSets(player: Player): void {
  const colors = new Set(player.properties.map((x) => x.color));
  for (const color of colors) {
    const sets = player.properties.filter((x) => x.color === color);
    if (sets.length < 2) continue;
    const size = PROPERTY_GROUPS[color].setSize;
    // Sets carrying buildings keep the earliest chunks (they are the ones that were complete).
    const ordered = [...sets].sort((a, b) => Number(!!(b.house || b.hotel)) - Number(!!(a.house || a.hotel)));
    const all = sets.flatMap((x) => x.cards);
    const cards = [...all.filter((c) => c.type === "property"), ...all.filter((c) => c.type !== "property")];
    ordered.forEach((set, i) => {
      set.cards = cards.slice(i * size, (i + 1) * size);
    });
    for (const set of ordered) {
      if (set.cards.length >= size) continue;
      if (set.house) { player.bank.push(set.house); delete set.house; }
      if (set.hotel) { player.bank.push(set.hotel); delete set.hotel; }
    }
    player.properties = player.properties.filter((x) => x.cards.length > 0);
  }
}

/**
 * Adds a property to a player's table. Joins an incomplete set of that colour when possible,
 * otherwise starts a new set. Returns the set the card ended up in.
 */
export function addPropertyToPlayer(
  s: GameState,
  player: Player,
  card: Card,
  color: PropertyColor,
  setId?: string,
): PropertySet {
  let set = setId ? player.properties.find((x) => x.id === setId) : undefined;
  // Normalising after a move can have filled the requested set (or merged it away): never overfill.
  if (set && (set.color !== color || isSetFull(set))) set = undefined;
  if (!set) set = player.properties.find((x) => x.color === color && !isSetFull(x));
  if (!set) {
    set = { id: newId(s, "set"), color, cards: [] };
    player.properties.push(set);
  }
  set.cards.push(card);
  normalizeSets(player);
  return player.properties.find((x) => x.cards.some((c) => c.id === card.id)) ?? set;
}

/** Gives a card (moved from another player) to `player`: properties to sets, everything else to the bank. */
export function receiveCard(s: GameState, player: Player, card: Card, color?: PropertyColor): void {
  if (isPropertyCard(card)) {
    const target = color ?? card.colors?.[0];
    if (target) {
      addPropertyToPlayer(s, player, card, target);
      return;
    }
  }
  player.bank.push(card);
}

export function hasWon(player: Player, rules: RuleOptions): boolean {
  return completeColors(player, rules).size >= SETS_TO_WIN;
}
