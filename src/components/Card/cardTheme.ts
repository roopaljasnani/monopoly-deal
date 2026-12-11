import type { PropertyColor } from "../../game/types/card.types";

/** Printed colours (taken from the physical deck, not the UI palette). */
export const CARD_HEX: Record<PropertyColor, string> = {
  brown: "#8b4a2e",
  "light-blue": "#aadff4",
  pink: "#e6197e",
  orange: "#f7941d",
  red: "#e5202b",
  yellow: "#fcd200",
  green: "#0fa84b",
  "dark-blue": "#1f5fb5",
  railroad: "#2a2a2a",
  utility: "#bcd6a2",
};

/** Colours whose header uses white lettering. */
export const LIGHT_TEXT: Record<PropertyColor, boolean> = {
  brown: true,
  "light-blue": false,
  pink: true,
  orange: true,
  red: true,
  yellow: false,
  green: true,
  "dark-blue": true,
  railroad: true,
  utility: false,
};

export const NUM_COLOR: Record<PropertyColor, string> = {
  brown: "#9a5233",
  "light-blue": "#3c9cc9",
  pink: "#d6288a",
  orange: "#f08a1c",
  red: "#d71f2a",
  yellow: "#c9a000",
  green: "#0e9a45",
  "dark-blue": "#1f5fb5",
  railroad: "#222",
  utility: "#5b8a47",
};

export const iconColor = (c: PropertyColor): string =>
  c === "utility" ? "#6fb25e" : c === "light-blue" ? "#6cc3ea" : CARD_HEX[c];

export interface ActionStyle {
  edge: string;
  ink: string;
  field?: string;
  circle: string;
  white?: boolean;
  /** title above the picture instead of below */
  titleTop?: boolean;
}

const BLUE = { edge: "#4db3e8", ink: "#12365e", field: "linear-gradient(170deg,#cfe0f3,#e4edf9)", circle: "#8ccdf1" };
const GREEN = { edge: "#8cc63f", ink: "#27510d", field: "linear-gradient(170deg,#dcecb0,#eef6d0)", circle: "#acd93c" };

export const ACTION_STYLE: Record<string, ActionStyle> = {
  "pass-go": { edge: "#fff", ink: "#2b2b2b", circle: "#fff", white: true },
  "double-rent": { edge: "#fff", ink: "#2b2b2b", circle: "#fff", white: true },
  "sly-deal": BLUE,
  "forced-deal": BLUE,
  "debt-collector": { ...BLUE, titleTop: true },
  house: BLUE,
  hotel: GREEN,
  "just-say-no": { ...GREEN, titleTop: true },
  birthday: {
    edge: "#ee3f95",
    ink: "#6e0f3c",
    field: "linear-gradient(170deg,#f8c3da,#fbd9e8)",
    circle: "#f27bb1",
    titleTop: true,
  },
  "deal-breaker": {
    edge: "#c58bdc",
    ink: "#3b1a52",
    field: "linear-gradient(170deg,#e4cff0,#f0e2f7)",
    circle: "#c79fe2",
  },
  "rent-any": { ...BLUE },
};

export const ACTION_TITLE: Record<string, string> = {
  "pass-go": "Pass Go",
  "double-rent": "Double the rent",
  "sly-deal": "Sly Deal",
  "forced-deal": "Forced Deal",
  "debt-collector": "Debt Collector",
  house: "House",
  hotel: "Hotel",
  "just-say-no": "Just say no",
  birthday: "It's your birthday",
  "deal-breaker": "Deal Breaker",
};

export const ACTION_TEXT: Record<string, string[]> = {
  "pass-go": ["Draw 2 cards."],
  "double-rent": ["Play with a rent card.", "Collect double the rent!"],
  "sly-deal": ["Steal one property from any player.", "You may not take a property that's part of a complete set."],
  "forced-deal": [
    "Swap any one of your properties with any one of another player's.",
    "You may not take a property that's part of a complete set.",
  ],
  "debt-collector": ["Collect M5 from any player."],
  house: ["Place on a complete property set to add M3 to rent.", "May not be placed on railroads or utilities."],
  hotel: ["Place on a complete property set that has a house to add M4 to rent.", "The house stays."],
  "just-say-no": ["Use any time when an action card is played against you."],
  birthday: ["Collect M2 from each player."],
  "deal-breaker": [
    "Steal a complete property set from any player, including any buildings.",
    "Place it in front of you.",
  ],
};

export interface MoneyStyle {
  edge: string;
  ink: string;
  t1: string;
  t2: string;
  wm: string;
  hl: string;
}
export const MONEY_STYLE: Record<number, MoneyStyle> = {
  1: { edge: "#fff", ink: "#7a7a86", t1: "#f1f3f1", t2: "#f7f0f5", wm: "rgba(170,160,200,.35)", hl: "#fff" },
  2: { edge: "#ee3f95", ink: "#6e0f3c", t1: "#fbc3dd", t2: "#f7a5cc", wm: "rgba(238,63,149,.38)", hl: "#fde2ee" },
  3: { edge: "#4db3e8", ink: "#12365e", t1: "#c8e8f8", t2: "#a8d9f2", wm: "rgba(79,183,234,.5)", hl: "#e4f5fd" },
  4: { edge: "#8cc63f", ink: "#27510d", t1: "#d8edb0", t2: "#bfe08a", wm: "rgba(110,170,40,.42)", hl: "#eef8d8" },
  5: { edge: "#b88ad8", ink: "#3b1a52", t1: "#e6cff2", t2: "#d3b3e8", wm: "rgba(150,90,190,.42)", hl: "#f3e6fa" },
  10: { edge: "#f7941d", ink: "#6b3300", t1: "#fcc98a", t2: "#f9ae55", wm: "rgba(220,110,0,.42)", hl: "#ffe3bd" },
};

/** Splits long names across two balanced lines, like the printed cards. */
export function splitName(name: string): string[] {
  if (name.length <= 10) return [name];
  const w = name.split(" ");
  if (w.length < 2) return [name];
  let best: { a: string; b: string; m: number } | null = null;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(" ");
    const b = w.slice(i).join(" ");
    const m = Math.max(a.length, b.length);
    if (!best || m < best.m) best = { a, b, m };
  }
  return best ? [best.a, best.b] : [name];
}
