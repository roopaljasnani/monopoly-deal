import type { Command } from "../../../game/types/command.types";

/** A command of one specific type. */
export type M<T extends Command["type"]> = Extract<Command, { type: T }>;
