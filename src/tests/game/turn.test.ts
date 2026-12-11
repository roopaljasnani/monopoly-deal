import { recapForTurnStart } from "../../components/game/helpers";
import { applyCommand, tryApplyCommand } from "../../game/engine/gameReducer";
import { allCards, cardId, scenario, run } from "../helpers";

describe("turn flow", () => {
  it("draws two cards for a normal turn", () => {
    const s = scenario({ hands: { p1: ["money-1", "money-2"] }, phase: "draw" });
    const next = run(s, { type: "DRAW", playerId: "p1" });
    expect(next.players[0]!.hand).toHaveLength(4);
    expect(next.turn.phase).toBe("play");
  });

  it("draws five when the hand is empty", () => {
    const s = scenario({ phase: "draw" });
    expect(run(s, { type: "DRAW", playerId: "p1" }).players[0]!.hand).toHaveLength(5);
  });

  it("cannot draw twice or out of turn", () => {
    const s = scenario({ phase: "draw", hands: { p1: ["money-1"] } });
    expect(tryApplyCommand(s, { type: "DRAW", playerId: "p2" }).ok).toBe(false);
    const drawn = run(s, { type: "DRAW", playerId: "p1" });
    expect(tryApplyCommand(drawn, { type: "DRAW", playerId: "p1" }).ok).toBe(false);
  });

  it("cannot play before drawing", () => {
    const s = scenario({ phase: "draw", hands: { p1: ["money-1"] } });
    const r = tryApplyCommand(s, { type: "BANK", playerId: "p1", cardId: cardId(s, "p1", "money-1") });
    expect(r.ok).toBe(false);
  });

  it("limits a turn to three plays", () => {
    const s = scenario({ hands: { p1: ["money-1", "money-2", "money-3", "money-4"] } });
    const ids = s.players[0]!.hand.map((c) => c.id);
    let next = s;
    for (let i = 0; i < 3; i++) next = run(next, { type: "BANK", playerId: "p1", cardId: ids[i]! });
    expect(next.turn.playsRemaining).toBe(0);
    const r = tryApplyCommand(next, { type: "BANK", playerId: "p1", cardId: ids[3]! });
    expect(r.ok).toBe(false);
  });

  it("forces a discard down to seven before the turn ends", () => {
    const refs = ["money-1", "money-2", "money-3", "money-4", "money-5", "money-10", "action-pass-go#1", "action-pass-go#2", "action-pass-go#3"];
    const s = scenario({ hands: { p1: refs } });
    const ended = run(s, { type: "END_TURN", playerId: "p1" });
    expect(ended.turn.phase).toBe("discard");
    expect(ended.activePlayerIndex).toBe(0);
    // wrong number of cards
    expect(tryApplyCommand(ended, { type: "DISCARD", playerId: "p1", cardIds: [ended.players[0]!.hand[0]!.id] }).ok).toBe(false);
    const two = ended.players[0]!.hand.slice(0, 2).map((c) => c.id);
    const done = applyCommand(ended, { type: "DISCARD", playerId: "p1", cardIds: two });
    expect(done.players[0]!.hand).toHaveLength(7);
    expect(done.discardPile.map((c) => c.id)).toEqual(two);
    expect(done.activePlayerIndex).toBe(1);
    expect(done.turn.phase).toBe("draw");
    expect(done.turn.playsRemaining).toBe(3);
  });

  it("refills an emptied hand with 5 cards before the turn passes, then draws 2 next time", () => {
    const s = scenario({ hands: { p1: ["money-1"], p2: ["money-2"] } });
    let next = run(s, { type: "BANK", playerId: "p1", cardId: s.players[0]!.hand[0]!.id }, { type: "END_TURN", playerId: "p1" });
    expect(next.players[0]!.hand).toHaveLength(5);
    expect(next.activePlayerIndex).toBe(1);
    expect(next.history.some((e) => e.playerId === "p1" && /drew 5 cards to refill/.test(e.message))).toBe(true);
    next = run(next, { type: "DRAW", playerId: "p2" }, { type: "END_TURN", playerId: "p2" });
    expect(next.turn.phase).toBe("draw");
    next = run(next, { type: "DRAW", playerId: "p1" });
    expect(next.players[0]!.hand).toHaveLength(7);
  });

  it("passes the turn to the next player (and wraps)", () => {
    let s = scenario({ players: 3, hands: { p1: ["money-1"] }, active: 2 });
    s = run(s, { type: "END_TURN", playerId: "p3" });
    expect(s.activePlayerIndex).toBe(0);
    s = run(s, { type: "DRAW", playerId: "p1" }, { type: "END_TURN", playerId: "p1" });
    expect(s.activePlayerIndex).toBe(1);
  });

  it("reshuffles the discard pile when the draw pile runs out", () => {
    const s = scenario({ phase: "draw", hands: { p1: ["money-1"] }, discard: ["money-2", "money-3", "money-4"] });
    s.drawPile = s.drawPile.slice(0, 1);
    const after = run(s, { type: "DRAW", playerId: "p1" });
    expect(after.players[0]!.hand).toHaveLength(3);
    expect(after.discardPile).toHaveLength(0);
    expect(allCards(after)).toHaveLength(allCards(s).length);
  });

  it("does not mutate the original state when a command is rejected", () => {
    const s = scenario({ hands: { p1: ["property-brown-1"] } });
    const snapshot = JSON.stringify(s);
    const r = tryApplyCommand(s, { type: "BANK", playerId: "p1", cardId: cardId(s, "p1", "property-brown-1") });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});

describe("turn recap", () => {
  it("lists what the others did since the viewer's last turn, without draws or their own plays", () => {
    let s = scenario({ hands: { p1: ["money-1", "money-3"], p2: ["money-2"] } });
    s = run(s, { type: "BANK", playerId: "p1", cardId: s.players[0]!.hand[0]!.id }, { type: "END_TURN", playerId: "p1" }, { type: "DRAW", playerId: "p2" });
    s = run(s, { type: "BANK", playerId: "p2", cardId: s.players[1]!.hand.find((c) => c.value === 2)!.id }, { type: "END_TURN", playerId: "p2" });
    s.history.unshift({ seq: 0, turnNumber: 1, kind: "info", message: "Game started. Player 1 goes first." });
    const recap = recapForTurnStart(s, "p1");
    expect(recap).toHaveLength(1);
    expect(recap[0]).toMatch(/banked M2/);
    expect(recap.join(" ")).not.toMatch(/Game started/);
    expect(recapForTurnStart(s, "p2")).toEqual([]); // it isn't p2's turn
  });
});
