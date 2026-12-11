import { excessCards } from "../../game/engine/payments";
import { tryApplyCommand } from "../../game/engine/gameReducer";
import { getDecisionMakerId } from "../../game/engine/selectors";
import type { GameState } from "../../game/types/game.types";
import { allCards, bankValue, cardId, run, scenario } from "../helpers";

const idsOf = (s: GameState, pid: string, ...refs: string[]) => refs.map((r) => cardId(s, pid, r));

describe("payments", () => {
  const debt = () =>
    scenario({
      hands: { p1: ["action-debt-collector"] },
      bank: { p2: ["money-1", "money-2", "money-3", "money-4"] },
      sets: { p2: [{ color: "brown", cards: ["property-brown-1"] }] },
    });

  it("transfers actual cards (no change given) into the receiver's bank", () => {
    let s = debt();
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(s.pending?.step).toBe("payment");
    expect(getDecisionMakerId(s)).toBe("p2");
    const pay = idsOf(s, "p2", "money-4", "money-2"); // M6 for a M5 debt – overpay, no change
    s = run(s, { type: "PAY", playerId: "p2", cardIds: pay });
    expect(s.pending).toBeNull();
    expect(s.players[0]!.bank.map((c) => c.id).sort()).toEqual([...pay].sort());
    expect(bankValue(s, "p2")).toBe(1 + 3);
    expect(s.discardPile.some((c) => c.actionType === "debt-collector")).toBe(true);
  });

  it("rejects underpayment when the debtor can afford it", () => {
    let s = debt();
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(tryApplyCommand(s, { type: "PAY", playerId: "p2", cardIds: idsOf(s, "p2", "money-1") }).ok).toBe(false);
  });

  it("allows paying with properties, which land in the receiver's property area", () => {
    let s = debt();
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    s = run(s, { type: "PAY", playerId: "p2", cardIds: idsOf(s, "p2", "property-brown-1", "money-4") });
    expect(s.players[0]!.properties[0]!.cards[0]!.definitionId).toBe("property-brown-1");
    expect(s.players[1]!.properties).toHaveLength(0);
  });

  it("cannot pay with cards in hand or unavailable cards", () => {
    let s = scenario({
      hands: { p1: ["action-debt-collector"], p2: ["money-10"] },
      bank: { p2: ["money-1", "money-2", "money-3", "money-4"] },
    });
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(tryApplyCommand(s, { type: "PAY", playerId: "p2", cardIds: idsOf(s, "p2", "money-10") }).ok).toBe(false);
    expect(tryApplyCommand(s, { type: "PAY", playerId: "p2", cardIds: ["nope"] }).ok).toBe(false);
    expect(tryApplyCommand(s, { type: "PAY", playerId: "p1", cardIds: [] }).ok).toBe(false);
  });

  it("automatically takes everything when the debtor can't afford it", () => {
    let s = scenario({ hands: { p1: ["action-debt-collector"] }, bank: { p2: ["money-1", "money-2"] } });
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(s.pending).toBeNull();
    expect(bankValue(s, "p1")).toBe(3);
    expect(bankValue(s, "p2")).toBe(0);
  });

  it("transfers nothing when the debtor owns nothing", () => {
    let s = scenario({ hands: { p1: ["action-debt-collector"] } });
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(s.pending).toBeNull();
    expect(bankValue(s, "p1")).toBe(0);
  });

  it("counts the action as a play and discards the card", () => {
    let s = scenario({ hands: { p1: ["action-debt-collector"] } });
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(s.turn.playsRemaining).toBe(2);
    expect(s.discardPile).toHaveLength(1);
  });
});

describe("Sly Deal", () => {
  it("steals a single property that is not in a complete set", () => {
    let s = scenario({
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1", "property-green-2"] }] },
    });
    const target = cardId(s, "p2", "property-green-1");
    s = run(s, {
      type: "PLAY_SLY_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-sly-deal"),
      targetId: "p2",
      targetCardId: target,
    });
    expect(s.players[0]!.properties[0]!.cards.map((c) => c.id)).toEqual([target]);
    expect(s.players[1]!.properties[0]!.cards).toHaveLength(1);
  });

  it("cannot steal from a complete set", () => {
    const s = scenario({
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "brown", cards: ["property-brown-1", "property-brown-2"] }] },
    });
    const r = tryApplyCommand(s, {
      type: "PLAY_SLY_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-sly-deal"),
      targetId: "p2",
      targetCardId: cardId(s, "p2", "property-brown-1"),
    });
    expect(r.ok).toBe(false);
  });

  it("can win the game by completing a third set", () => {
    let s = scenario({
      hands: { p1: ["action-sly-deal"] },
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"] },
          { color: "utility", cards: ["property-utility-1", "property-utility-2"] },
          { color: "dark-blue", cards: ["property-dark-blue-1"] },
        ],
        p2: [{ color: "dark-blue", cards: ["property-dark-blue-2"] }],
      },
    });
    s = run(s, {
      type: "PLAY_SLY_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-sly-deal"),
      targetId: "p2",
      targetCardId: cardId(s, "p2", "property-dark-blue-2"),
    });
    expect(s.status).toBe("finished");
    expect(s.winnerId).toBe("p1");
  });
});

describe("Forced Deal", () => {
  const setup = () =>
    scenario({
      hands: { p1: ["action-forced-deal"] },
      sets: {
        p1: [{ color: "red", cards: ["property-red-1"] }],
        p2: [{ color: "brown", cards: ["property-brown-1", "property-brown-2"] }],
      },
    });

  const setupIncomplete = () =>
    scenario({
      hands: { p1: ["action-forced-deal"] },
      sets: {
        p1: [{ color: "red", cards: ["property-red-1"] }],
        p2: [{ color: "brown", cards: ["property-brown-1"] }],
      },
    });

  it("exchanges one property each from incomplete sets", () => {
    let s = setupIncomplete();
    s = run(s, {
      type: "PLAY_FORCED_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-forced-deal"),
      targetId: "p2",
      giveCardId: cardId(s, "p1", "property-red-1"),
      takeCardId: cardId(s, "p2", "property-brown-1"),
    });
    expect(s.players[0]!.properties.map((x) => x.color)).toEqual(["brown"]);
    expect(s.players[1]!.properties.map((x) => x.color)).toEqual(["red"]);
  });

  it("the house-rule option allows taking from a complete set", () => {
    let s = setup();
    s.rules.forcedDealProtectsCompleteSets = false;
    s = run(s, {
      type: "PLAY_FORCED_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-forced-deal"),
      targetId: "p2",
      giveCardId: cardId(s, "p1", "property-red-1"),
      takeCardId: cardId(s, "p2", "property-brown-1"),
    });
    expect(s.players[0]!.properties.map((x) => x.color)).toEqual(["brown"]);
  });

  it("you may give away a property from your own complete set", () => {
    let s = scenario({
      hands: { p1: ["action-forced-deal"] },
      sets: {
        p1: [{ color: "brown", cards: ["property-brown-1", "property-brown-2"] }],
        p2: [{ color: "red", cards: ["property-red-1"] }],
      },
    });
    s = run(s, {
      type: "PLAY_FORCED_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-forced-deal"),
      targetId: "p2",
      giveCardId: cardId(s, "p1", "property-brown-1"),
      takeCardId: cardId(s, "p2", "property-red-1"),
    });
    expect(s.players[0]!.properties.flatMap((x) => x.cards).length).toBe(2);
  });

  it("won't take from a complete set by default (printed rule)", () => {
    const s = setup();
    s.rules.forcedDealProtectsCompleteSets = true;
    const r = tryApplyCommand(s, {
      type: "PLAY_FORCED_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-forced-deal"),
      targetId: "p2",
      giveCardId: cardId(s, "p1", "property-red-1"),
      takeCardId: cardId(s, "p2", "property-brown-1"),
    });
    expect(r.ok).toBe(false);
  });

  it("can't give a property you don't own", () => {
    const s = setup();
    const r = tryApplyCommand(s, {
      type: "PLAY_FORCED_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-forced-deal"),
      targetId: "p2",
      giveCardId: cardId(s, "p2", "property-brown-1"),
      takeCardId: cardId(s, "p2", "property-brown-2"),
    });
    expect(r.ok).toBe(false);
  });
});

describe("Deal Breaker", () => {
  const setup = () =>
    scenario({
      hands: { p1: ["action-deal-breaker"] },
      sets: {
        p2: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"], house: "house" },
          { color: "green", cards: ["property-green-1"] },
        ],
      },
    });

  it("transfers a complete set along with its buildings", () => {
    let s = setup();
    s = run(s, {
      type: "PLAY_DEAL_BREAKER",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-deal-breaker"),
      targetId: "p2",
      setId: s.players[1]!.properties[0]!.id,
    });
    expect(s.players[0]!.properties[0]!.cards).toHaveLength(2);
    expect(s.players[0]!.properties[0]!.house).toBeDefined();
    expect(s.players[1]!.properties.map((x) => x.color)).toEqual(["green"]);
  });

  it("cannot target an incomplete set", () => {
    const s = setup();
    const r = tryApplyCommand(s, {
      type: "PLAY_DEAL_BREAKER",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-deal-breaker"),
      targetId: "p2",
      setId: s.players[1]!.properties[1]!.id,
    });
    expect(r.ok).toBe(false);
  });
});

describe("Just Say No", () => {
  const setup = (extra: Parameters<typeof scenario>[0] = {}) =>
    scenario({
      hands: { p1: ["action-sly-deal", "action-just-say-no#1"], p2: ["action-just-say-no#2"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
      ...extra,
    });
  const sly = (s: GameState) => ({
    type: "PLAY_SLY_DEAL" as const,
    playerId: "p1",
    cardId: cardId(s, "p1", "action-sly-deal"),
    targetId: "p2",
    targetCardId: cardId(s, "p2", "property-green-1"),
  });

  it("gives the target a response window before the action executes", () => {
    let s = setup();
    s = run(s, sly(s));
    expect(s.pending?.step).toBe("response");
    expect(getDecisionMakerId(s)).toBe("p2");
    expect(s.players[0]!.properties).toHaveLength(0); // not executed prematurely
  });

  it("cancels the action; the play is still consumed and cards are discarded", () => {
    let s = setup();
    s = run(s, sly(s));
    s = run(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p2", cardId: cardId(s, "p2", "action-just-say-no#2") });
    // p1 holds a JSN so is offered a counter; they decline.
    expect(getDecisionMakerId(s)).toBe("p1");
    s = run(s, { type: "DECLINE_RESPONSE", playerId: "p1" });
    expect(s.pending).toBeNull();
    expect(s.players[0]!.properties).toHaveLength(0);
    expect(s.players[1]!.properties).toHaveLength(1);
    expect(s.turn.playsRemaining).toBe(2);
    expect(s.discardPile.map((c) => c.definitionId).sort()).toEqual(["action-just-say-no", "action-sly-deal"]);
  });

  it("supports response chains (JSN on a JSN restores the action)", () => {
    let s = setup();
    s = run(s, sly(s));
    s = run(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p2", cardId: cardId(s, "p2", "action-just-say-no#2") });
    s = run(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p1", cardId: cardId(s, "p1", "action-just-say-no#1") });
    // target has no further JSN, so the action resolves.
    expect(s.pending).toBeNull();
    expect(s.players[0]!.properties[0]!.cards[0]!.definitionId).toBe("property-green-1");
    expect(s.discardPile.filter((c) => c.definitionId === "action-just-say-no")).toHaveLength(2);
  });

  it("with the counter rule off, a Just Say No is final", () => {
    let s = scenario({
      counterable: false,
      hands: { p1: ["action-sly-deal", "action-just-say-no"], p2: ["action-just-say-no"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
    });
    s = run(s, sly(s));
    s = run(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p2", cardId: cardId(s, "p2", "action-just-say-no") });
    expect(s.pending).toBeNull(); // p1 isn't even offered a counter
    expect(s.players[0]!.properties).toHaveLength(0);
    expect(s.players[1]!.properties).toHaveLength(1);
  });

  it("shows a human the final No before the action is cancelled", () => {
    let s = scenario({
      counterable: false,
      confirmTakings: true,
      hands: { p1: ["action-sly-deal", "action-just-say-no"], p2: ["action-just-say-no"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
    });
    s = run(s, sly(s));
    s = run(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p2", cardId: cardId(s, "p2", "action-just-say-no") });
    expect(s.pending?.responderId).toBe("p1");
    expect(
      tryApplyCommand(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p1", cardId: cardId(s, "p1", "action-just-say-no") })
        .ok,
    ).toBe(false);
    s = run(s, { type: "DECLINE_RESPONSE", playerId: "p1" });
    expect(s.pending).toBeNull();
    expect(s.players[1]!.properties).toHaveLength(1);
  });

  it("skips the prompt automatically when the target can't respond", () => {
    let s = scenario({
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
    });
    s = run(s, sly(s));
    expect(s.pending).toBeNull();
    expect(s.players[0]!.properties).toHaveLength(1);
  });

  it("pauses for a human who is about to lose a property, even without a Just Say No", () => {
    let s = scenario({
      confirmTakings: true,
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
    });
    s = run(s, sly(s));
    expect(s.pending?.step).toBe("response");
    expect(s.pending?.responderId).toBe("p2");
    expect(s.players[1]!.properties).toHaveLength(1); // nothing has moved yet
    s = run(s, { type: "DECLINE_RESPONSE", playerId: "p2" });
    expect(s.pending).toBeNull();
    expect(s.players[1]!.properties).toHaveLength(0);
    expect(s.players[0]!.properties).toHaveLength(1);
  });

  it("only the current responder may decide", () => {
    let s = setup();
    s = run(s, sly(s));
    expect(tryApplyCommand(s, { type: "DECLINE_RESPONSE", playerId: "p1" }).ok).toBe(false);
    expect(
      tryApplyCommand(s, {
        type: "RESPOND_JUST_SAY_NO",
        playerId: "p1",
        cardId: cardId(s, "p1", "action-just-say-no#1"),
      }).ok,
    ).toBe(false);
    expect(tryApplyCommand(s, { type: "END_TURN", playerId: "p1" }).ok).toBe(false);
  });

  it("declining lets the action resolve", () => {
    let s = setup();
    s = run(s, sly(s), { type: "DECLINE_RESPONSE", playerId: "p2" });
    expect(s.pending).toBeNull();
    expect(s.players[0]!.properties).toHaveLength(1);
  });

  it("can't be played as a normal action, only banked", () => {
    const s = scenario({ hands: { p1: ["action-just-say-no"] } });
    const id = cardId(s, "p1", "action-just-say-no");
    expect(tryApplyCommand(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p1", cardId: id }).ok).toBe(false);
    expect(tryApplyCommand(s, { type: "BANK", playerId: "p1", cardId: id }).ok).toBe(true);
  });
});

describe("It's My Birthday", () => {
  it("resolves for each opponent independently, each with their own Just Say No", () => {
    let s = scenario({
      players: 3,
      hands: { p1: ["action-birthday"], p2: ["action-just-say-no"] },
      bank: { p2: ["money-5"], p3: ["money-1", "money-2", "money-3"] },
    });
    s = run(s, { type: "PLAY_BIRTHDAY", playerId: "p1", cardId: cardId(s, "p1", "action-birthday") });
    // p2 may respond first
    expect(getDecisionMakerId(s)).toBe("p2");
    s = run(s, { type: "RESPOND_JUST_SAY_NO", playerId: "p2", cardId: cardId(s, "p2", "action-just-say-no") });
    // p1 has no counter-JSN, so p2's cancellation stands. p3 still owes M2.
    expect(s.pending?.claimIndex).toBe(1);
    expect(getDecisionMakerId(s)).toBe("p3");
    expect(s.pending?.step).toBe("payment");
    s = run(s, { type: "PAY", playerId: "p3", cardIds: idsOf(s, "p3", "money-2") });
    expect(s.pending).toBeNull();
    expect(bankValue(s, "p1")).toBe(2);
    expect(bankValue(s, "p2")).toBe(5); // untouched
  });

  it("collects M2 from everyone", () => {
    let s = scenario({
      players: 4,
      hands: { p1: ["action-birthday"] },
      bank: { p2: ["money-2"], p3: ["money-3"], p4: ["money-1", "money-1#2"] },
    });
    s = run(s, { type: "PLAY_BIRTHDAY", playerId: "p1", cardId: cardId(s, "p1", "action-birthday") });
    // p3 has M3 > M2 so must choose
    expect(s.pending?.step).toBe("payment");
    expect(getDecisionMakerId(s)).toBe("p3");
    s = run(s, { type: "PAY", playerId: "p3", cardIds: idsOf(s, "p3", "money-3") });
    expect(s.pending).toBeNull();
    expect(bankValue(s, "p1")).toBe(2 + 3 + 2);
  });
});

describe("Rent and Double the Rent", () => {
  const sets = { p1: [{ color: "red" as const, cards: ["property-red-1", "property-red-2"] }] };

  it("charges every opponent the colour rent for two-colour cards", () => {
    let s = scenario({
      players: 3,
      hands: { p1: ["rent-red-yellow"] },
      bank: { p2: ["money-1", "money-5"], p3: ["money-10"] },
      sets,
    });
    s = run(s, {
      type: "PLAY_RENT",
      playerId: "p1",
      cardId: cardId(s, "p1", "rent-red-yellow"),
      color: "red",
      doubleCardIds: [],
    });
    // red x2 = M3; p2 has M6 -> must choose; p3 has M10 single card -> must choose
    expect(s.pending?.claims.map((c) => (c.kind === "payment" ? c.amount : 0))).toEqual([3, 3]);
    s = run(s, { type: "PAY", playerId: "p2", cardIds: idsOf(s, "p2", "money-5") });
    s = run(s, { type: "PAY", playerId: "p3", cardIds: idsOf(s, "p3", "money-10") });
    expect(bankValue(s, "p1")).toBe(15);
  });

  it("Any-Colour Rent charges one chosen player and requires a target", () => {
    const s = scenario({
      players: 3,
      hands: { p1: ["rent-any"] },
      bank: { p2: ["money-5"], p3: ["money-5#2"] },
      sets,
    });
    const id = cardId(s, "p1", "rent-any");
    expect(
      tryApplyCommand(s, { type: "PLAY_RENT", playerId: "p1", cardId: id, color: "red", doubleCardIds: [] }).ok,
    ).toBe(false);
    const next = run(s, {
      type: "PLAY_RENT",
      playerId: "p1",
      cardId: id,
      color: "red",
      doubleCardIds: [],
      targetId: "p3",
    });
    expect(next.pending?.claims).toHaveLength(1);
    expect(next.pending?.claims[0]?.targetId).toBe("p3");
  });

  it("Double the Rent doubles the amount and uses an extra play", () => {
    let s = scenario({
      hands: { p1: ["rent-red-yellow", "action-double-rent"] },
      bank: { p2: ["money-10", "money-1"] },
      sets,
    });
    s = run(s, {
      type: "PLAY_RENT",
      playerId: "p1",
      cardId: cardId(s, "p1", "rent-red-yellow"),
      color: "red",
      doubleCardIds: [cardId(s, "p1", "action-double-rent")],
    });
    expect(s.turn.playsRemaining).toBe(1);
    expect(s.pending?.claims[0]).toMatchObject({ amount: 6 });
    s = run(s, { type: "PAY", playerId: "p2", cardIds: idsOf(s, "p2", "money-10") });
    expect(s.discardPile.map((c) => c.definitionId).sort()).toEqual(["action-double-rent", "rent-red-yellow"]);
  });

  it("needs enough plays for the doubles and valid cards", () => {
    const s = scenario({ hands: { p1: ["rent-red-yellow", "action-double-rent", "action-double-rent#2"] }, sets });
    s.turn.playsRemaining = 1;
    const rent = cardId(s, "p1", "rent-red-yellow");
    expect(
      tryApplyCommand(s, {
        type: "PLAY_RENT",
        playerId: "p1",
        cardId: rent,
        color: "red",
        doubleCardIds: [cardId(s, "p1", "action-double-rent")],
      }).ok,
    ).toBe(false);
  });

  it("rejects rent for colours you don't own or the card doesn't cover", () => {
    const s = scenario({ hands: { p1: ["rent-red-yellow"] }, sets });
    const id = cardId(s, "p1", "rent-red-yellow");
    expect(
      tryApplyCommand(s, { type: "PLAY_RENT", playerId: "p1", cardId: id, color: "yellow", doubleCardIds: [] }).ok,
    ).toBe(false);
    expect(
      tryApplyCommand(s, { type: "PLAY_RENT", playerId: "p1", cardId: id, color: "green", doubleCardIds: [] }).ok,
    ).toBe(false);
  });

  it("Double the Rent can't be played on its own", () => {
    const s = scenario({ hands: { p1: ["action-double-rent"] } });
    expect(
      tryApplyCommand(s, { type: "PLAY_BIRTHDAY", playerId: "p1", cardId: cardId(s, "p1", "action-double-rent") }).ok,
    ).toBe(false);
  });

  it("charges for the full rent including House and Hotel", () => {
    let s = scenario({
      hands: { p1: ["rent-any"] },
      bank: { p2: ["money-10", "money-5", "money-4", "money-3"] },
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
    s = run(s, {
      type: "PLAY_RENT",
      playerId: "p1",
      cardId: cardId(s, "p1", "rent-any"),
      color: "dark-blue",
      doubleCardIds: [],
      targetId: "p2",
    });
    expect(s.pending?.claims[0]).toMatchObject({ amount: 15 });
  });

  it("every card is always in exactly one place", () => {
    let s = scenario({
      players: 3,
      hands: { p1: ["rent-red-yellow", "action-birthday"] },
      bank: { p2: ["money-5"], p3: ["money-5#2"] },
      sets,
    });
    const before = allCards(s).length;
    s = run(s, {
      type: "PLAY_RENT",
      playerId: "p1",
      cardId: cardId(s, "p1", "rent-red-yellow"),
      color: "red",
      doubleCardIds: [],
    });
    expect(allCards(s)).toHaveLength(before);
    expect(new Set(allCards(s).map((c) => c.id)).size).toBe(before);
  });
});

describe("pending action locking", () => {
  it("blocks normal plays while an action awaits payment", () => {
    let s = scenario({
      hands: { p1: ["action-debt-collector", "money-1"] },
      bank: { p2: ["money-4", "money-3"] },
    });
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    expect(tryApplyCommand(s, { type: "BANK", playerId: "p1", cardId: cardId(s, "p1", "money-1") }).ok).toBe(false);
    expect(tryApplyCommand(s, { type: "END_TURN", playerId: "p1" }).ok).toBe(false);
  });

  it("a non-active player wins immediately if a Forced Deal completes their third set", () => {
    let s = scenario({
      hands: { p1: ["action-forced-deal"] },
      sets: {
        p1: [
          { color: "dark-blue", cards: ["property-dark-blue-2"] },
          { color: "red", cards: ["property-red-1"] },
        ],
        p2: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"] },
          { color: "utility", cards: ["property-utility-1", "property-utility-2"] },
          { color: "dark-blue", cards: ["property-dark-blue-1"] },
          { color: "yellow", cards: ["property-yellow-1"] },
        ],
      },
    });
    s = run(s, {
      type: "PLAY_FORCED_DEAL",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-forced-deal"),
      targetId: "p2",
      giveCardId: cardId(s, "p1", "property-dark-blue-2"),
      takeCardId: cardId(s, "p2", "property-yellow-1"),
    });
    expect(s.status).toBe("finished");
    expect(s.winnerId).toBe("p2");
  });

  it("the collector wins mid-payment when a paid property completes their third set", () => {
    let s = scenario({
      hands: { p1: ["action-debt-collector"] },
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"] },
          { color: "utility", cards: ["property-utility-1", "property-utility-2"] },
          { color: "dark-blue", cards: ["property-dark-blue-1"] },
        ],
      },
      bank: { p2: ["money-3"] },
    });
    s.players[1]!.properties = [
      {
        id: "x1",
        color: "dark-blue",
        cards: [
          s.drawPile.splice(
            s.drawPile.findIndex((c) => c.definitionId === "property-dark-blue-2"),
            1,
          )[0]!,
        ],
      },
    ];
    s = run(s, {
      type: "PLAY_DEBT_COLLECTOR",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-debt-collector"),
      targetId: "p2",
    });
    // p2 owns M3 + a M4 property = M7 > M5, so they choose; both are needed anyway
    s = run(s, { type: "PAY", playerId: "p2", cardIds: idsOf(s, "p2", "property-dark-blue-2", "money-3") });
    expect(s.status).toBe("finished");
    expect(s.winnerId).toBe("p1");
    expect(s.pending).toBeNull();
  });

  it("rejects every command once the game is finished", () => {
    let s = scenario({
      hands: { p1: ["property-dark-blue-2"] },
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"] },
          { color: "utility", cards: ["property-utility-1", "property-utility-2"] },
          { color: "dark-blue", cards: ["property-dark-blue-1"] },
        ],
      },
    });
    s = run(s, { type: "PLAY_PROPERTY", playerId: "p1", cardId: cardId(s, "p1", "property-dark-blue-2") });
    expect(tryApplyCommand(s, { type: "END_TURN", playerId: "p1" }).ok).toBe(false);
  });
});

describe("excessCards (paying no more than needed)", () => {
  it("flags cards that could be dropped and stays empty for a minimal payment", () => {
    const s = scenario({ bank: { p2: ["money-1", "money-2", "money-3", "money-5"] } });
    const p2 = s.players[1]!;
    const id = (v: number) => p2.bank.find((c) => c.value === v)!.id;
    expect(excessCards(p2, [id(3), id(2)], 2).map((c) => c.value)).toEqual([2, 3]); // either one alone already covers M2
    expect(excessCards(p2, [id(1), id(2)], 3)).toEqual([]); // 1 + 2 = exactly 3
    expect(excessCards(p2, [id(5)], 2)).toEqual([]); // unavoidable overpay: nothing to drop
    expect(excessCards(p2, [id(1)], 5)).toEqual([]); // not enough yet
  });
});
