import { CARD_DEFINITIONS, PLAYABLE_DECK_SIZE } from "../../game/cards/cardDefinitions";
import { createDeck } from "../../game/cards/deckFactory";
import { createGame } from "../../game/engine/createGame";
import { shuffle } from "../../utils/shuffle";
import { allCards } from "../helpers";

describe("deck", () => {
  const deck = createDeck();

  it("has exactly 106 playable cards", () => {
    expect(deck).toHaveLength(PLAYABLE_DECK_SIZE);
  });

  it("matches the official category counts", () => {
    const count = (type: string) => deck.filter((c) => c.type === type).length;
    expect(count("money")).toBe(20);
    expect(count("property")).toBe(28);
    expect(count("property-wild")).toBe(11);
    expect(count("rent")).toBe(13);
    expect(count("action") + count("house") + count("hotel")).toBe(34);
  });

  it("has the right money distribution", () => {
    const money = (v: number) => deck.filter((c) => c.type === "money" && c.value === v).length;
    expect([money(1), money(2), money(3), money(4), money(5), money(10)]).toEqual([6, 5, 3, 3, 2, 1]);
  });

  it("has the right action quantities", () => {
    const n = (a: string) => deck.filter((c) => c.actionType === a).length;
    expect(n("deal-breaker")).toBe(2);
    expect(n("forced-deal")).toBe(3);
    expect(n("sly-deal")).toBe(3);
    expect(n("just-say-no")).toBe(3);
    expect(n("debt-collector")).toBe(3);
    expect(n("birthday")).toBe(3);
    expect(n("double-rent")).toBe(2);
    expect(n("pass-go")).toBe(10);
    expect(deck.filter((c) => c.type === "house")).toHaveLength(3);
    expect(deck.filter((c) => c.type === "hotel")).toHaveLength(2);
  });

  it("has the right property quantities per colour", () => {
    const n = (color: string) => deck.filter((c) => c.type === "property" && c.colors?.[0] === color).length;
    expect(n("brown")).toBe(2);
    expect(n("light-blue")).toBe(3);
    expect(n("pink")).toBe(3);
    expect(n("orange")).toBe(3);
    expect(n("red")).toBe(3);
    expect(n("yellow")).toBe(3);
    expect(n("green")).toBe(3);
    expect(n("dark-blue")).toBe(2);
    expect(n("railroad")).toBe(4);
    expect(n("utility")).toBe(2);
  });

  it("has the right wild and rent quantities", () => {
    const wilds = (id: string) => deck.filter((c) => c.definitionId === `wild-${id}`).length;
    expect(wilds("lightblue-brown")).toBe(1);
    expect(wilds("lightblue-railroad")).toBe(1);
    expect(wilds("pink-orange")).toBe(2);
    expect(wilds("red-yellow")).toBe(2);
    expect(wilds("darkblue-green")).toBe(1);
    expect(wilds("green-railroad")).toBe(1);
    expect(wilds("railroad-utility")).toBe(1);
    expect(wilds("multicolor")).toBe(2);
    const rents = (id: string) => deck.filter((c) => c.definitionId === `rent-${id}`).length;
    expect([rents("lightblue-brown"), rents("pink-orange"), rents("red-yellow"), rents("darkblue-green"), rents("railroad-utility"), rents("any")]).toEqual([2, 2, 2, 2, 2, 3]);
  });

  it("matches definition quantities exactly", () => {
    const total = CARD_DEFINITIONS.reduce((n, d) => n + d.count, 0);
    expect(total).toBe(106);
  });

  it("gives every card a unique runtime id", () => {
    expect(new Set(deck.map((c) => c.id)).size).toBe(deck.length);
  });

  it("shuffling neither loses nor duplicates cards", () => {
    const { items } = shuffle(deck, 7);
    expect(items).toHaveLength(deck.length);
    expect(new Set(items.map((c) => c.id))).toEqual(new Set(deck.map((c) => c.id)));
    expect(items.map((c) => c.id)).not.toEqual(deck.map((c) => c.id));
  });

  it("shuffling is deterministic for a given seed", () => {
    expect(shuffle(deck, 99).items.map((c) => c.id)).toEqual(shuffle(deck, 99).items.map((c) => c.id));
  });
});

describe("createGame", () => {
  const players = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, type: "human" as const, avatar: "red" }));

  it.each([2, 3, 4, 5])("initialises a %i-player game with 5 cards each", (n) => {
    const g = createGame({ mode: "pass-and-play", players: players(n), seed: 1 });
    expect(g.players).toHaveLength(n);
    for (const p of g.players) expect(p.hand).toHaveLength(5);
    expect(g.drawPile).toHaveLength(106 - 5 * n);
    expect(g.status).toBe("playing");
    expect(g.turn.phase).toBe("draw");
  });

  it("puts every card in exactly one place", () => {
    const g = createGame({ mode: "pass-and-play", players: players(4), seed: 5 });
    const cards = allCards(g);
    expect(cards).toHaveLength(106);
    expect(new Set(cards.map((c) => c.id)).size).toBe(106);
  });

  it("rejects bad player counts and names", () => {
    expect(() => createGame({ mode: "pass-and-play", players: players(1) })).toThrow();
    expect(() => createGame({ mode: "pass-and-play", players: players(6) })).toThrow();
    expect(() =>
      createGame({ mode: "pass-and-play", players: [{ name: " ", type: "human", avatar: "red" }, ...players(1)] }),
    ).toThrow(/empty/);
    expect(() =>
      createGame({
        mode: "pass-and-play",
        players: [
          { name: "Sam", type: "human", avatar: "red" },
          { name: "sam", type: "human", avatar: "blue" },
        ],
      }),
    ).toThrow(/Duplicate/);
  });
});
