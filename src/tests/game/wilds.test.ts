import { describe, expect, it } from "vitest";
import { tryApplyCommand } from "../../game/engine/gameReducer";
import { generateMoves } from "../../game/engine/legalMoves";
import type { GameState } from "../../game/types/game.types";
import { cardId, run, scenario } from "../helpers";

const strict = { wildsNeedAProperty: true } as const;
const setsOf = (s: GameState, id: string) => s.players.find((p) => p.id === id)!.properties;
const colours = (s: GameState, id: string) =>
  setsOf(s, id).map((x) => `${x.color}:${x.cards.map((c) => c.definitionId).join("+")}`);

describe("the Multicolour Wild can't sit on its own", () => {
  it("can't be played to stand alone while the player has other cards on the table", () => {
    const s = scenario({
      ...strict,
      hands: { p1: ["wild-multicolor"] },
      sets: { p1: [{ color: "red", cards: ["property-red-1"] }] },
    });
    // it can only join the Red set – never start a new colour
    const moves = generateMoves(s, "p1").filter((m) => m.type === "PLAY_PROPERTY");
    expect(moves.map((m) => (m as { color?: string }).color)).toEqual(["red"]);
    const r = tryApplyCommand(s, {
      type: "PLAY_PROPERTY",
      playerId: "p1",
      cardId: cardId(s, "p1", "wild-multicolor"),
      color: "dark-blue",
    });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.error).toMatch(/Wild has to go on a Dark Blue property/i);
  });

  it("goes on a set that holds a real property, or a two-colour Wild", () => {
    const s = scenario({
      ...strict,
      hands: { p1: ["wild-multicolor"] },
      sets: {
        p1: [
          { color: "red", cards: ["property-red-1"] },
          { color: "light-blue", cards: ["wild-lightblue-railroad"] },
        ],
      },
    });
    const colorsOffered = generateMoves(s, "p1")
      .filter((m) => m.type === "PLAY_PROPERTY")
      .map((m) => (m as { color?: string }).color)
      .sort();
    expect(colorsOffered).toEqual(["light-blue", "red"]);
  });

  it("may stand alone only for a player with nothing else on the table", () => {
    const s = scenario({ ...strict, hands: { p1: ["wild-multicolor"] } });
    expect(generateMoves(s, "p1").filter((m) => m.type === "PLAY_PROPERTY").length).toBeGreaterThan(5);
  });

  it("can't be moved off to start a set of its own", () => {
    const s = scenario({
      ...strict,
      sets: {
        p1: [
          { color: "railroad", cards: ["property-railroad-1", "wild-multicolor"] },
          { color: "red", cards: ["property-red-1"] },
        ],
      },
    });
    const wild = setsOf(s, "p1")[0]!.cards.find((c) => c.type === "property-wild")!;
    const offered = generateMoves(s, "p1").filter((m) => m.type === "MOVE_PROPERTY" && m.cardId === wild.id);
    expect(offered.every((m) => m.type === "MOVE_PROPERTY" && !!m.toSetId)).toBe(true); // only onto existing sets
    const r = tryApplyCommand(s, { type: "MOVE_PROPERTY", playerId: "p1", cardId: wild.id, color: "brown" });
    expect(r.ok).toBe(false);
  });
});

describe("two-colour Wilds are free to start a set by themselves", () => {
  it("can be played alone, in either of its colours", () => {
    const s = scenario({
      ...strict,
      hands: { p1: ["wild-lightblue-railroad"] },
      sets: { p1: [{ color: "red", cards: ["property-red-1"] }] },
    });
    const colorsOffered = generateMoves(s, "p1")
      .filter((m) => m.type === "PLAY_PROPERTY")
      .map((m) => (m as { color?: string }).color)
      .sort();
    expect(colorsOffered).toEqual(["light-blue", "railroad"]);
    const next = run(s, {
      type: "PLAY_PROPERTY",
      playerId: "p1",
      cardId: cardId(s, "p1", "wild-lightblue-railroad"),
      color: "light-blue",
    });
    expect(colours(next, "p1").sort()).toEqual(["light-blue:wild-lightblue-railroad", "red:property-red-1"]);
  });

  it("can be moved out of a set to become a fresh set of its other colour", () => {
    const s = scenario({
      ...strict,
      sets: {
        p1: [
          { color: "railroad", cards: ["property-railroad-1", "wild-lightblue-railroad"] },
          { color: "red", cards: ["property-red-1"] },
        ],
      },
    });
    const wild = setsOf(s, "p1")[0]!.cards.find((c) => c.type === "property-wild")!;
    const next = run(s, { type: "MOVE_PROPERTY", playerId: "p1", cardId: wild.id, color: "light-blue" });
    expect(colours(next, "p1").sort()).toEqual([
      "light-blue:wild-lightblue-railroad",
      "railroad:property-railroad-1",
      "red:property-red-1",
    ]);
  });

  it("can still join a matching set it can stand in for", () => {
    const s = scenario({
      ...strict,
      sets: {
        p1: [
          { color: "railroad", cards: ["property-railroad-1", "wild-lightblue-railroad"] },
          { color: "light-blue", cards: ["property-light-blue-1"] },
        ],
      },
    });
    const wild = setsOf(s, "p1")[0]!.cards.find((c) => c.type === "property-wild")!;
    const light = setsOf(s, "p1")[1]!;
    const next = run(s, { type: "MOVE_PROPERTY", playerId: "p1", cardId: wild.id, toSetId: light.id });
    expect(colours(next, "p1").sort()).toEqual([
      "light-blue:property-light-blue-1+wild-lightblue-railroad",
      "railroad:property-railroad-1",
    ]);
  });
});

describe("a Multicolour Wild whose cards are taken doesn't sit idle", () => {
  const stealLightBlue = (extra: Parameters<typeof scenario>[0] = {}) => {
    let s = scenario({
      ...strict,
      hands: { p1: ["action-sly-deal"] },
      sets: {
        p2: [
          { color: "light-blue", cards: ["property-light-blue-1", "wild-multicolor"] },
          { color: "red", cards: ["property-red-1"] },
        ],
      },
      ...extra,
    });
    const target = setsOf(s, "p2")[0]!.cards.find((c) => c.type === "property")!.id;
    s = run(s, {
      type: "PLAY_SLY_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-sly-deal"),
      targetId: "p2",
      targetCardId: target,
    });
    return s;
  };

  it("moves to another property after a Sly Deal", () => {
    const s = stealLightBlue();
    expect(colours(s, "p2")).toEqual(["red:property-red-1+wild-multicolor"]);
    expect(colours(s, "p1")).toEqual(["light-blue:property-light-blue-1"]);
  });

  it("goes to the property closest to finishing", () => {
    const s = stealLightBlue({
      sets: {
        p2: [
          { color: "light-blue", cards: ["property-light-blue-1", "wild-multicolor"] },
          { color: "red", cards: ["property-red-1"] },
          { color: "yellow", cards: ["property-yellow-1", "property-yellow-2"] },
        ],
      },
    });
    expect(colours(s, "p2").sort()).toEqual([
      "red:property-red-1",
      "yellow:property-yellow-1+property-yellow-2+wild-multicolor",
    ]);
  });

  it("stays put only when the player has nothing else left on the table", () => {
    const s = stealLightBlue({
      sets: { p2: [{ color: "light-blue", cards: ["property-light-blue-1", "wild-multicolor"] }] },
    });
    expect(colours(s, "p2")).toEqual(["light-blue:wild-multicolor"]);
  });

  it("leaves a two-colour Wild alone as a set of its own", () => {
    let s = scenario({
      ...strict,
      hands: { p1: ["action-sly-deal"] },
      sets: {
        p2: [
          { color: "light-blue", cards: ["property-light-blue-1", "wild-lightblue-railroad"] },
          { color: "red", cards: ["property-red-1"] },
        ],
      },
    });
    const target = setsOf(s, "p2")[0]!.cards.find((c) => c.type === "property")!.id;
    s = run(s, {
      type: "PLAY_SLY_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-sly-deal"),
      targetId: "p2",
      targetCardId: target,
    });
    expect(colours(s, "p2").sort()).toEqual(["light-blue:wild-lightblue-railroad", "red:property-red-1"]);
  });

  it("also happens when the property is paid away to settle a debt", () => {
    let s = scenario({
      ...strict,
      hands: { p1: ["action-debt-collector"] },
      bank: { p2: ["money-4", "money-3"] },
      sets: {
        p2: [
          { color: "light-blue", cards: ["property-light-blue-1", "wild-multicolor"] },
          { color: "red", cards: ["property-red-1"] },
        ],
      },
    });
    const property = setsOf(s, "p2")[0]!.cards.find((c) => c.type === "property")!;
    const money = s.players[1]!.bank.find((c) => c.value === 4)!;
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(s.pending?.step).toBe("payment");
    s = run(s, { type: "PAY", playerId: "p2", cardIds: [property.id, money.id] }); // M1 + M4 = M5
    expect(colours(s, "p2")).toEqual(["red:property-red-1+wild-multicolor"]);
    expect(colours(s, "p1")).toEqual(["light-blue:property-light-blue-1"]);
  });
});

describe("the Multicolour Wild is not money", () => {
  it("can't be used to pay a debt, and an owner with nothing else pays nothing", () => {
    let s = scenario({
      ...strict,
      hands: { p1: ["action-debt-collector"] },
      sets: { p2: [{ color: "light-blue", cards: ["wild-multicolor"] }] },
    });
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(s.pending).toBeNull(); // nothing payable: nothing happens
    expect(s.players[1]!.properties[0]!.cards).toHaveLength(1); // the Wild stayed with its owner
  });
});
