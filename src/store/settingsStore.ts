import { create } from "zustand";
import type { Difficulty, GameMode } from "../game/types/game.types";
import { loadJSON, saveSettingsJSON } from "./persistence";

export type AISpeed = "fast" | "normal" | "slow";
export type TableTheme = "felt" | "wood" | "night";

export const AI_DELAY_MS: Record<AISpeed, number> = { fast: 250, normal: 650, slow: 1200 };

export interface SetupDefaults {
  mode: GameMode;
  aiCount: number;
  difficulty: Difficulty;
  humanName: string;
  passPlayNames: string[];
  /** How many of passPlayNames were actually seated last time. */
  passPlayCount: number;
  avatars: string[];
}

export interface Settings {
  soundEnabled: boolean;
  aiSpeed: AISpeed;
  tableTheme: TableTheme;
  setup: SetupDefaults;
}

const DEFAULT_SETTINGS: Settings = {
  soundEnabled: true,
  aiSpeed: "normal",
  tableTheme: "felt",
  setup: {
    mode: "computer",
    aiCount: 1,
    difficulty: "medium",
    humanName: "",
    passPlayNames: ["Player 1", "Player 2", "Player 3", "Player 4", "Player 5"],
    passPlayCount: 3,
    avatars: ["red", "blue", "green", "orange", "purple"],
  },
};

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  setSetup: (patch: Partial<SetupDefaults>) => void;
}

const loaded = loadJSON<Settings>("settings", DEFAULT_SETTINGS);

export const useSettings = create<SettingsStore>((set, get) => ({
  ...DEFAULT_SETTINGS,
  ...loaded,
  setup: { ...DEFAULT_SETTINGS.setup, ...loaded.setup },
  set: (patch) => {
    set(patch);
    persist(get());
  },
  setSetup: (patch) => {
    set({ setup: { ...get().setup, ...patch } });
    persist(get());
  },
}));

function persist(s: SettingsStore) {
  saveSettingsJSON({ soundEnabled: s.soundEnabled, aiSpeed: s.aiSpeed, tableTheme: s.tableTheme, setup: s.setup });
}
