import { beforeEach, describe, expect, it } from "vitest";
import { createGame } from "../../game/engine/createGame";
import { clearGame, isValidGameState, loadGame, migrateGame, saveGame, type Migration } from "../../store/persistence";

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

  describe("schema migrations", () => {
    const stamp =
      (n: number): Migration =>
      (g) => ({ ...g, schemaVersion: n, [`upgradedTo${n}`]: true });

    it("upgrades an old save one version at a time", () => {
      const out = migrateGame({ a: 1 }, 1, { 1: stamp(2), 2: stamp(3) }, 3) as Record<string, unknown>;
      expect(out).toMatchObject({ a: 1, schemaVersion: 3, upgradedTo2: true, upgradedTo3: true });
    });

    it("leaves a current save alone", () => {
      const g = { a: 1 };
      expect(migrateGame(g, 3, {}, 3)).toBe(g);
    });

    it("gives up (null) on a save from a newer app or with a missing step", () => {
      expect(migrateGame({}, 4, {}, 3)).toBeNull();
      expect(migrateGame({}, 1, { 1: stamp(2) }, 3)).toBeNull();
      expect(migrateGame(null, 1, {}, 3)).toBeNull();
      expect(migrateGame({}, Number.NaN, {}, 3)).toBeNull();
    });

    it("loads a save written with the current version and drops a newer one", () => {
      const g = createGame(config);
      localStorage.setItem("monopoly-deal:game", JSON.stringify({ version: 999, savedAt: 0, game: g }));
      expect(loadGame()).toBeNull();
    });
  });
});
