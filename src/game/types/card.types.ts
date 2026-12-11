export type PropertyColor =
  | "brown"
  | "light-blue"
  | "pink"
  | "orange"
  | "red"
  | "yellow"
  | "green"
  | "dark-blue"
  | "railroad"
  | "utility";

/** `hidden` is only ever produced by redaction (see engine/view.ts) to stand in for unseen cards. */
export type CardType =
  | "money"
  | "property"
  | "property-wild"
  | "action"
  | "rent"
  | "house"
  | "hotel"
  | "hidden";

export type ActionType =
  | "deal-breaker"
  | "forced-deal"
  | "sly-deal"
  | "just-say-no"
  | "debt-collector"
  | "birthday"
  | "double-rent"
  | "pass-go";

/** A single physical card. `id` is unique at runtime, `definitionId` is stable per card kind. */
export interface Card {
  id: string;
  definitionId: string;
  type: CardType;
  name: string;
  /** Monetary value (what it is worth when banked or used as payment). */
  value: number;
  /**
   * property: the single colour. property-wild: colours it can represent.
   * rent: colours the rent card can charge for.
   */
  colors?: PropertyColor[];
  /** True for the multicolour Wild and the Any-Colour Rent card. */
  anyColor?: boolean;
  actionType?: ActionType;
}

export interface CardDefinition {
  id: string;
  type: Exclude<CardType, "hidden">;
  name: string;
  value: number;
  count: number;
  colors?: PropertyColor[];
  anyColor?: boolean;
  actionType?: ActionType;
  description: string;
}

export interface PropertyGroupConfig {
  color: PropertyColor;
  label: string;
  /** Cards needed for a complete set. */
  setSize: number;
  /** Rent by number of cards in the set (index 0 = 1 card). */
  rent: number[];
  /** Whether Houses / Hotels can be added. */
  allowsBuildings: boolean;
  /** Hex colour used for UI, kept here so the data is the single source of truth. */
  hex: string;
}
