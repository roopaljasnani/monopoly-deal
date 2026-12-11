import type { PropertyColor, PropertyGroupConfig } from "../types/card.types";

export const PROPERTY_GROUPS: Record<PropertyColor, PropertyGroupConfig> = {
  brown: { color: "brown", label: "Brown", setSize: 2, rent: [1, 2], allowsBuildings: true, hex: "#8b5a3c" },
  "light-blue": {
    color: "light-blue",
    label: "Light Blue",
    setSize: 3,
    rent: [1, 2, 3],
    allowsBuildings: true,
    hex: "#8fd3f4",
  },
  pink: { color: "pink", label: "Pink", setSize: 3, rent: [1, 2, 4], allowsBuildings: true, hex: "#e84a9b" },
  orange: { color: "orange", label: "Orange", setSize: 3, rent: [1, 3, 5], allowsBuildings: true, hex: "#f28a16" },
  red: { color: "red", label: "Red", setSize: 3, rent: [2, 3, 6], allowsBuildings: true, hex: "#e0312e" },
  yellow: { color: "yellow", label: "Yellow", setSize: 3, rent: [2, 4, 6], allowsBuildings: true, hex: "#f4cb37" },
  green: { color: "green", label: "Green", setSize: 3, rent: [2, 4, 7], allowsBuildings: true, hex: "#2e9e4f" },
  "dark-blue": {
    color: "dark-blue",
    label: "Dark Blue",
    setSize: 2,
    rent: [3, 8],
    allowsBuildings: true,
    hex: "#1f4fa8",
  },
  railroad: {
    color: "railroad",
    label: "Railroad",
    setSize: 4,
    rent: [1, 2, 3, 4],
    allowsBuildings: false,
    hex: "#2b2b2f",
  },
  utility: { color: "utility", label: "Utility", setSize: 2, rent: [1, 2], allowsBuildings: false, hex: "#b9c2b0" },
};

export const ALL_COLORS: PropertyColor[] = [
  "brown",
  "light-blue",
  "pink",
  "orange",
  "red",
  "yellow",
  "green",
  "dark-blue",
  "railroad",
  "utility",
];

export const HOUSE_RENT_BONUS = 3;
export const HOTEL_RENT_BONUS = 4;
export const SETS_TO_WIN = 3;
