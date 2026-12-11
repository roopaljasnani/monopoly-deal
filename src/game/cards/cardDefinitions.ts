import type { ActionType, CardDefinition, PropertyColor } from "../types/card.types";
import { ALL_COLORS } from "./propertyGroups";

/**
 * The complete 106-card playable manifest (the physical edition also ships 4 reference cards).
 * Everything is data driven – no UI or engine code hard-codes quantities.
 */

const money = (value: number, count: number): CardDefinition => ({
  id: `money-${value}`,
  type: "money",
  name: `M${value}`,
  value,
  count,
  description: `Worth M${value}. Add to your bank.`,
});

const PROPERTY_CARDS: { color: PropertyColor; names: string[]; value: number }[] = [
  { color: "brown", value: 1, names: ["Mediterranean Avenue", "Baltic Avenue"] },
  { color: "light-blue", value: 1, names: ["Oriental Avenue", "Vermont Avenue", "Connecticut Avenue"] },
  { color: "pink", value: 2, names: ["St. Charles Place", "States Avenue", "Virginia Avenue"] },
  { color: "orange", value: 2, names: ["St. James Place", "Tennessee Avenue", "New York Avenue"] },
  { color: "red", value: 3, names: ["Kentucky Avenue", "Indiana Avenue", "Illinois Avenue"] },
  { color: "yellow", value: 3, names: ["Atlantic Avenue", "Ventnor Avenue", "Marvin Gardens"] },
  { color: "green", value: 4, names: ["Pacific Avenue", "North Carolina Avenue", "Pennsylvania Avenue"] },
  { color: "dark-blue", value: 4, names: ["Park Place", "Boardwalk"] },
  { color: "railroad", value: 2, names: ["Reading Railroad", "Pennsylvania Railroad", "B&O Railroad", "Short Line"] },
  { color: "utility", value: 2, names: ["Electric Company", "Water Works"] },
];

const propertyDefinitions: CardDefinition[] = PROPERTY_CARDS.flatMap(({ color, names, value }) =>
  names.map(
    (name, i): CardDefinition => ({
      id: `property-${color}-${i + 1}`,
      type: "property",
      name,
      value,
      count: 1,
      colors: [color],
      description: `A ${color.replace("-", " ")} property.`,
    }),
  ),
);

const wild = (
  id: string,
  colors: PropertyColor[],
  value: number,
  count: number,
  name: string,
): CardDefinition => ({
  id: `wild-${id}`,
  type: "property-wild",
  name,
  value,
  count,
  colors,
  description:
    colors.length === ALL_COLORS.length
      ? "Counts as any property colour. Cannot be banked."
      : "Counts as either colour. Cannot be banked.",
});

const wildDefinitions: CardDefinition[] = [
  wild("lightblue-brown", ["light-blue", "brown"], 1, 1, "Light Blue / Brown Wild"),
  wild("lightblue-railroad", ["light-blue", "railroad"], 4, 1, "Light Blue / Railroad Wild"),
  wild("pink-orange", ["pink", "orange"], 2, 2, "Pink / Orange Wild"),
  wild("red-yellow", ["red", "yellow"], 3, 2, "Red / Yellow Wild"),
  wild("darkblue-green", ["dark-blue", "green"], 4, 1, "Dark Blue / Green Wild"),
  wild("green-railroad", ["green", "railroad"], 4, 1, "Green / Railroad Wild"),
  wild("railroad-utility", ["railroad", "utility"], 2, 1, "Railroad / Utility Wild"),
  { ...wild("multicolor", [...ALL_COLORS], 0, 2, "Multicolour Wild"), anyColor: true },
];

const action = (
  actionType: ActionType,
  name: string,
  value: number,
  count: number,
  description: string,
): CardDefinition => ({
  id: `action-${actionType}`,
  type: "action",
  name,
  value,
  count,
  actionType,
  description,
});

const actionDefinitions: CardDefinition[] = [
  action("deal-breaker", "Deal Breaker", 5, 2, "Steal a complete property set from any player."),
  action("forced-deal", "Forced Deal", 3, 3, "Swap one of your properties with one of another player's (not from a complete set)."),
  action("sly-deal", "Sly Deal", 3, 3, "Steal a property from a player — but not from a complete set."),
  action("just-say-no", "Just Say No", 4, 3, "Cancel an action played against you. Costs no play."),
  action("debt-collector", "Debt Collector", 3, 3, "Collect M5 from any player."),
  action("birthday", "It's Your Birthday", 2, 3, "Collect M2 from each player."),
  action("double-rent", "Double the Rent", 1, 2, "Play with a Rent card to double the rent."),
  { id: "house", type: "house", name: "House", value: 3, count: 3, description: "Add M3 rent to a complete set." },
  { id: "hotel", type: "hotel", name: "Hotel", value: 4, count: 2, description: "Add M4 rent to a set with a House." },
  action("pass-go", "Pass Go", 1, 10, "Draw 2 extra cards."),
];

const rent = (
  id: string,
  name: string,
  colors: PropertyColor[],
  count: number,
  anyColor = false,
): CardDefinition => ({
  id: `rent-${id}`,
  type: "rent",
  name,
  value: anyColor ? 3 : 1,
  count,
  colors,
  anyColor,
  description: anyColor
    ? "Charge ONE player rent for any colour you own."
    : "All players pay you rent for one of these colours.",
});

const rentDefinitions: CardDefinition[] = [
  rent("lightblue-brown", "Rent: Light Blue / Brown", ["light-blue", "brown"], 2),
  rent("pink-orange", "Rent: Pink / Orange", ["pink", "orange"], 2),
  rent("red-yellow", "Rent: Red / Yellow", ["red", "yellow"], 2),
  rent("darkblue-green", "Rent: Dark Blue / Green", ["dark-blue", "green"], 2),
  rent("railroad-utility", "Rent: Railroad / Utility", ["railroad", "utility"], 2),
  rent("any", "Rent: Any Colour", [...ALL_COLORS], 3, true),
];

export const CARD_DEFINITIONS: CardDefinition[] = [
  money(1, 6),
  money(2, 5),
  money(3, 3),
  money(4, 3),
  money(5, 2),
  money(10, 1),
  ...propertyDefinitions,
  ...wildDefinitions,
  ...actionDefinitions,
  ...rentDefinitions,
];

export const PLAYABLE_DECK_SIZE = 106;
