import { generateMoves } from "../../game/engine/legalMoves";
import { calculateRent } from "../../game/engine/rentCalculator";
import { tryApplyCommand } from "../../game/engine/gameReducer";
import { completeColors } from "../../game/engine/properties";
import { cardId, run, scenario } from "../helpers";

describe("banking rules", () => {
  it("banks money and action cards at face value", () => {
    const s = scenario({ hands: { p1: ["money-5", "action-sly-deal"] } });
    const next = run(
      s,
      { type: "BANK", playerId: "p1", cardId: cardId(s, "p1", "money-5") },
      { type: "BANK", playerId: "p1", cardId: cardId(s, "p1", "action-sly-deal") },
    );
    expect(next.players[0]!.bank.map((c) => c.value)).toEqual([5, 3]);
    expect(next.turn.playsRemaining).toBe(1);
  });

  it("rejects banking any property card", () => {
    const s = scenario({ hands: { p1: ["property-red-1", "wild-multicolor", "wild-red-yellow"] } });
    for (const ref of ["property-red-1", "wild-multicolor", "wild-red-yellow"]) {
      expect(tryApplyCommand(s, { type: "BANK", playerId: "p1", cardId: cardId(s, "p1", ref) }).ok).toBe(false);
    }
  });
});

describe("property placement", () => {
  it("groups properties by colour and joins incomplete sets", () => {
    const s = scenario({ hands: { p1: ["property-green-1", "property-green-2", "property-brown-1"] } });
    const next = run(
      s,
      ...s.players[0]!.hand.map((c) => ({ type: "PLAY_PROPERTY" as const, playerId: "p1", cardId: c.id })),
    );
    const sets = next.players[0]!.properties;
    expect(sets).toHaveLength(2);
    expect(sets.find((x) => x.color === "green")!.cards).toHaveLength(2);
  });

  it("starts a new set once the previous one of that colour is complete", () => {
    const s = scenario({
      hands: { p1: ["property-brown-2"] },
      sets: { p1: [{ color: "brown", cards: ["property-brown-1"] }] },
    });
    const full = scenario({
      hands: { p1: ["property-brown-2"] },
      sets: { p1: [{ color: "brown", cards: ["property-brown-1", "wild-lightblue-brown"] }] },
    });
    expect(
      run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: cardId(s, "p1", "property-brown-2") }).players[0]!
        .properties,
    ).toHaveLength(1);
    expect(
      run(full, { type: "PLAY_PROPERTY", playerId: "p1", cardId: cardId(full, "p1", "property-brown-2") }).players[0]!
        .properties,
    ).toHaveLength(2);
  });

  it("requires a valid colour for wild cards", () => {
    const s = scenario({ hands: { p1: ["wild-pink-orange"] } });
    const id = cardId(s, "p1", "wild-pink-orange");
    expect(tryApplyCommand(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: id }).ok).toBe(false);
    expect(tryApplyCommand(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: id, color: "red" }).ok).toBe(false);
    const ok = run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: id, color: "orange" });
    expect(ok.players[0]!.properties[0]!.color).toBe("orange");
  });

  it("lets a multicolour wild represent anything", () => {
    const s = scenario({ hands: { p1: ["wild-multicolor"] } });
    const id = cardId(s, "p1", "wild-multicolor");
    const ok = run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: id, color: "utility" });
    expect(ok.players[0]!.properties[0]!.color).toBe("utility");
  });

  it("moves and reassigns wilds for free during your turn", () => {
    const s = scenario({
      hands: {},
      sets: {
        p1: [
          { color: "pink", cards: ["property-pink-1", "wild-pink-orange"] },
          { color: "orange", cards: ["property-orange-1"] },
        ],
      },
    });
    const wild = cardId(s, "p1", "wild-pink-orange");
    const toOrange = s.players[0]!.properties[1]!.id;
    const next = run(s, { type: "MOVE_PROPERTY", playerId: "p1", cardId: wild, toSetId: toOrange });
    expect(next.turn.playsRemaining).toBe(3);
    expect(next.players[0]!.properties.find((x) => x.color === "orange")!.cards).toHaveLength(2);
    // reassign into a brand new set of the other colour
    const again = run(next, { type: "MOVE_PROPERTY", playerId: "p1", cardId: wild, color: "pink" });
    expect(again.players[0]!.properties.find((x) => x.color === "pink")!.cards).toHaveLength(2);
    // a non-wild property can't change colour
    const reg = cardId(s, "p1", "property-pink-1");
    expect(tryApplyCommand(s, { type: "MOVE_PROPERTY", playerId: "p1", cardId: reg, color: "red" }).ok).toBe(false);
  });

  it("cannot move cards into a full set", () => {
    const s = scenario({
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"] },
          { color: "light-blue", cards: ["wild-lightblue-brown"] },
        ],
      },
    });
    const wild = cardId(s, "p1", "wild-lightblue-brown");
    expect(
      tryApplyCommand(s, {
        type: "MOVE_PROPERTY",
        playerId: "p1",
        cardId: wild,
        toSetId: s.players[0]!.properties[0]!.id,
      }).ok,
    ).toBe(false);
  });
});

describe("set completion and winning", () => {
  const sets = [
    { color: "brown" as const, cards: ["property-brown-1", "property-brown-2"] },
    { color: "dark-blue" as const, cards: ["property-dark-blue-1"] },
    { color: "utility" as const, cards: ["property-utility-1", "property-utility-2"] },
  ];

  it("wins immediately on the third complete set of different colours", () => {
    const s = scenario({ hands: { p1: ["property-dark-blue-2"] }, sets: { p1: sets } });
    const won = run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: cardId(s, "p1", "property-dark-blue-2") });
    expect(won.status).toBe("finished");
    expect(won.winnerId).toBe("p1");
  });

  it("does not win with two complete sets", () => {
    const s = scenario({ hands: { p1: ["property-dark-blue-2"] }, sets: { p1: sets.slice(0, 2) } });
    const next = run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: cardId(s, "p1", "property-dark-blue-2") });
    expect(next.status).toBe("playing");
  });

  it("counts two complete sets of the same colour as one colour", () => {
    const s = scenario({
      hands: { p1: ["property-brown-2"] },
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "wild-lightblue-brown"] },
          { color: "brown", cards: ["wild-multicolor"] },
          { color: "utility", cards: ["property-utility-1", "property-utility-2"] },
        ],
      },
    });
    // brown(2) + brown-wild-only needs 2 cards: add property-brown-2 to the second brown set
    const next = run(s, {
      type: "PLAY_PROPERTY",
      playerId: "p1",
      cardId: cardId(s, "p1", "property-brown-2"),
      setId: s.players[0]!.properties[1]!.id,
    });
    expect(completeColors(next.players[0]!, next.rules).size).toBe(2);
    expect(next.status).toBe("playing");
  });

  it("lets wild cards complete sets", () => {
    const s = scenario({
      hands: { p1: ["wild-darkblue-green"] },
      sets: { p1: [sets[0]!, sets[2]!, { color: "dark-blue", cards: ["property-dark-blue-1"] }] },
    });
    const won = run(s, {
      type: "PLAY_PROPERTY",
      playerId: "p1",
      cardId: cardId(s, "p1", "wild-darkblue-green"),
      color: "dark-blue",
    });
    expect(won.winnerId).toBe("p1");
  });

  it("detects a win after rearranging a wild", () => {
    const s = scenario({
      sets: {
        p1: [
          sets[0]!,
          sets[2]!,
          { color: "dark-blue", cards: ["property-dark-blue-1"] },
          { color: "green", cards: ["wild-darkblue-green"] },
        ],
      },
    });
    const won = run(s, {
      type: "MOVE_PROPERTY",
      playerId: "p1",
      cardId: cardId(s, "p1", "wild-darkblue-green"),
      toSetId: s.players[0]!.properties[2]!.id,
    });
    expect(won.winnerId).toBe("p1");
  });
});

describe("rent calculation and buildings", () => {
  it("uses the colour rent table by set size", () => {
    const mk = (n: number) =>
      scenario({
        sets: {
          p1: [
            {
              color: "railroad",
              cards: ["property-railroad-1", "property-railroad-2", "property-railroad-3", "property-railroad-4"].slice(
                0,
                n,
              ),
            },
          ],
        },
      });
    expect([1, 2, 3, 4].map((n) => calculateRent(mk(n).players[0]!, "railroad"))).toEqual([1, 2, 3, 4]);
    const green = scenario({ sets: { p1: [{ color: "green", cards: ["property-green-1", "property-green-2"] }] } });
    expect(calculateRent(green.players[0]!, "green")).toBe(4);
    expect(calculateRent(green.players[0]!, "red")).toBe(0);
  });

  it("adds House (+3) and Hotel (+4) to complete sets", () => {
    const s = scenario({
      sets: {
        p1: [
          {
            color: "dark-blue",
            cards: ["property-dark-blue-1", "property-dark-blue-2"],
            house: "house",
            hotel: "hotel",
          },
        ],
      },
    });
    expect(calculateRent(s.players[0]!, "dark-blue")).toBe(8 + 3 + 4);
  });

  it("only allows a House on a complete, eligible set, and a Hotel only after a House", () => {
    const base = {
      hands: { p1: ["house", "hotel", "house#2"] },
    };
    const incomplete = scenario({ ...base, sets: { p1: [{ color: "green", cards: ["property-green-1"] }] } });
    expect(
      tryApplyCommand(incomplete, {
        type: "PLAY_BUILDING",
        playerId: "p1",
        cardId: cardId(incomplete, "p1", "house"),
        setId: incomplete.players[0]!.properties[0]!.id,
      }).ok,
    ).toBe(false);

    const complete = scenario({
      ...base,
      sets: { p1: [{ color: "brown", cards: ["property-brown-1", "property-brown-2"] }] },
    });
    const setId = complete.players[0]!.properties[0]!.id;
    expect(
      tryApplyCommand(complete, {
        type: "PLAY_BUILDING",
        playerId: "p1",
        cardId: cardId(complete, "p1", "hotel"),
        setId,
      }).ok,
    ).toBe(false);
    const withHouse = run(complete, {
      type: "PLAY_BUILDING",
      playerId: "p1",
      cardId: cardId(complete, "p1", "house"),
      setId,
    });
    expect(
      tryApplyCommand(withHouse, {
        type: "PLAY_BUILDING",
        playerId: "p1",
        cardId: cardId(withHouse, "p1", "house#2"),
        setId,
      }).ok,
    ).toBe(false);
    const withHotel = run(withHouse, {
      type: "PLAY_BUILDING",
      playerId: "p1",
      cardId: cardId(withHouse, "p1", "hotel"),
      setId,
    });
    expect(calculateRent(withHotel.players[0]!, "brown")).toBe(2 + 3 + 4);
  });

  it("rejects buildings on railroads and utilities", () => {
    const s = scenario({
      hands: { p1: ["house"] },
      sets: { p1: [{ color: "utility", cards: ["property-utility-1", "property-utility-2"] }] },
    });
    expect(
      tryApplyCommand(s, {
        type: "PLAY_BUILDING",
        playerId: "p1",
        cardId: cardId(s, "p1", "house"),
        setId: s.players[0]!.properties[0]!.id,
      }).ok,
    ).toBe(false);
  });

  it("can only move a House once its set has been broken up, and then only to another complete set", () => {
    const broken = scenario({
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1"], house: "house" }, // a property was stolen: the House is stranded
          { color: "dark-blue", cards: ["property-dark-blue-1", "property-dark-blue-2"] },
        ],
      },
    });
    const offered = generateMoves(broken, "p1").filter((m) => m.type === "MOVE_BUILDING");
    expect(offered).toEqual([
      {
        type: "MOVE_BUILDING",
        playerId: "p1",
        cardId: cardId(broken, "p1", "house"),
        toSetId: broken.players[0]!.properties[1]!.id,
      },
    ]);
    const next = run(broken, offered[0]!);
    expect(next.players[0]!.properties[1]!.house).toBeDefined();
    expect(next.players[0]!.properties[0]!.house).toBeUndefined();

    // A House on a healthy complete set stays put: no shuffling it to whichever set you are about to charge.
    const healthy = scenario({
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"], house: "house" },
          { color: "dark-blue", cards: ["property-dark-blue-1", "property-dark-blue-2"] },
        ],
      },
    });
    expect(generateMoves(healthy, "p1").some((m) => m.type === "MOVE_BUILDING")).toBe(false);
    expect(
      tryApplyCommand(healthy, {
        type: "MOVE_BUILDING",
        playerId: "p1",
        cardId: cardId(healthy, "p1", "house"),
        toSetId: healthy.players[0]!.properties[1]!.id,
      }).ok,
    ).toBe(false);

    // A House stranded under a Hotel is not offered until the Hotel moves (to a complete set that has a House).
    const stuck = scenario({
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1"], house: "house", hotel: "hotel" },
          { color: "dark-blue", cards: ["property-dark-blue-1", "property-dark-blue-2"], house: "house" },
        ],
      },
    });
    const stuckMoves = generateMoves(stuck, "p1").filter((m) => m.type === "MOVE_BUILDING");
    expect(stuckMoves.map((m) => (m as { cardId: string }).cardId)).toEqual([
      stuck.players[0]!.properties[0]!.hotel!.id,
    ]);
  });
});

describe("set normalisation", () => {
  it("lets a real property replace a Wild's slot in a full set (wild gets bumped to its own set)", () => {
    let s = scenario({
      hands: { p1: ["property-dark-blue-1"] },
      sets: { p1: [{ color: "dark-blue", cards: ["property-dark-blue-2", "wild-multicolor"] }] },
    });
    s = run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: cardId(s, "p1", "property-dark-blue-1") });
    const sets = s.players[0]!.properties.filter((x) => x.color === "dark-blue");
    expect(sets).toHaveLength(2);
    expect(sets[0]!.cards.every((c) => c.type === "property")).toBe(true);
    expect(sets[0]!.cards).toHaveLength(2);
    expect(sets[1]!.cards.map((c) => c.type)).toEqual(["property-wild"]);
  });
});

describe("moving a Wild into a set that normalisation refills", () => {
  it("never overfills the target set", () => {
    // p1: a complete Light Blue set that includes the Wild, plus a spare Light Blue card on its own.
    let s = scenario({
      sets: {
        p1: [
          { color: "light-blue", cards: ["property-light-blue-3"] },
          { color: "light-blue", cards: ["property-light-blue-1", "property-light-blue-2", "wild-lightblue-brown"] },
        ],
      },
    });
    const spare = s.players[0]!.properties[0]!;
    const wildId = s.players[0]!.properties[1]!.cards.find((c) => c.type === "property-wild")!.id;
    s = run(s, { type: "MOVE_PROPERTY", playerId: "p1", cardId: wildId, toSetId: spare.id });
    for (const set of s.players[0]!.properties) expect(set.cards.length).toBeLessThanOrEqual(3);
    expect(s.players[0]!.properties.flatMap((x) => x.cards)).toHaveLength(4);
  });
});
