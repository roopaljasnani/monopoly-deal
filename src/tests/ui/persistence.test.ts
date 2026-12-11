import { beforeEach, describe, expect, it } from "vitest";
import { createGame } from "../../game/engine/createGame";
import { clearGame, isValidGameState, loadGame, saveGame } from "../../store/persistence";

const config = {
  mode: "computer" as const,
  players: [
    { name: "You", type: "human" as const, avatar: "red" },
    { name: "Penny", type: "ai" as const, difficulty: "easy" as const, avatar: "blue" },
  ],
  seed: 7,
};

describe("persistence", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips a game", () => {
    const g = createGame(config);
    saveGame(g);
    expect(loadGame()).toEqual(g);
  });

  it("discards corrupt saves", () => {
    localStorage.setItem("monopoly-deal:game", "{not json");
    expect(loadGame()).toBeNull();
  });

  it("discards saves from another schema version", () => {
    const g = createGame(config);
    saveGame({ ...g, schemaVersion: 999 });
    expect(loadGame()).toBeNull();
  });

  it("rejects games whose card count is wrong", () => {
    const g = createGame(config);
    g.drawPile.pop();
    expect(isValidGameState(g)).toBe(false);
  });

  it("clears the save", () => {
    saveGame(createGame(config));
    clearGame();
    expect(loadGame()).toBeNull();
  });
});
