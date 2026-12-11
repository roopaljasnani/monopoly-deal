/** Thrown for any command that violates the rules. The original state is never mutated. */
export class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameRuleError";
  }
}

export function rule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new GameRuleError(message);
}
