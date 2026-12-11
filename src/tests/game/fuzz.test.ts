import { choosePayment } from "../../game/ai/choosePayment";
import { generateMoves } from "../../game/engine/legalMoves";
import { PROPERTY_GROUPS } from "../../game/cards/propertyGroups";
import { createGame } from "../../game/engine/createGame";
import { applyCommand, tryApplyCommand } from "../../game/engine/gameReducer";
import { completeColors, isSetComplete, isSetFull } from "../../game/engine/properties";
import { getDecisionMakerId } from "../../game/engine/selectors";
import type { Command } from "../../game/types/command.types";
import type { GameState } from "../../game/types/game.types";
import { makeRandom } from "../../utils/shuffle";
import { allCards } from "../helpers";

/** Random-but-legal "chaos monkey" player: every decision is drawn from what the UI could offer. */
function randomCommand(s: GameState, rnd: () => number): Command {
  const id = getDecisionMakerId(s)!;
  const me = s.players.find((p) => p.id === id)!;
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  if (s.pending) {
    if (s.pending.step === "response") {
      const jsn = me.hand.find((c) => c.actionType === "just-say-no");
      const canNo = s.pending.chain.length === 0 || s.rules.justSayNoCanBeCountered;
      return jsn && canNo && rnd() < 0.5
        ? { type: "RESPOND_JUST_SAY_NO", playerId: id, cardId: jsn.id }
        : { type: "DECLINE_RESPONSE", playerId: id };
    }
    const claim = s.pending.claims[s.pending.claimIndex]!;
    const amount = claim.kind === "payment" ? claim.amount : 0;
    return { type: "PAY", playerId: id, cardIds: choosePayment(s, id, amount, "medium", rnd) };
  }
  if (s.turn.phase === "draw") return { type: "DRAW", playerId: id };
  if (s.turn.phase === "discard") {
    const hand = [...me.hand];
    return { type: "DISCARD", playerId: id, cardIds: hand.slice(0, hand.length - 7).map((c) => c.id) };
  }
  const moves = generateMoves(s, id);
  if (moves.length === 0 || rnd() < 0.08) return { type: "END_TURN", playerId: id };
  return pick(moves);
}

function checkInvariants(s: GameState, where: string) {
  const cards = allCards(s);
  if (cards.length !== 106 || new Set(cards.map((c) => c.id)).size !== 106)
    throw new Error(`${where}: card conservation broken (${cards.length})`);
  const setIds = new Set<string>();
  for (const p of s.players) {
    for (const set of p.properties) {
      if (set.cards.length === 0 && !set.house && !set.hotel)
        throw new Error(`${where}: empty set ${set.id} for ${p.id}`);
      if (setIds.has(set.id)) throw new Error(`${where}: duplicate set id ${set.id}`);
      setIds.add(set.id);
      for (const c of set.cards) {
        const ok = c.anyColor || c.colors?.includes(set.color);
        if (!ok) throw new Error(`${where}: ${c.name} can't be ${set.color}`);
      }
      if (set.cards.length > PROPERTY_GROUPS[set.color].setSize) throw new Error(`${where}: overfull ${set.color} set`);
      if (set.hotel && !set.house) throw new Error(`${where}: hotel without house`);
      if ((set.house || set.hotel) && (set.color === "railroad" || set.color === "utility"))
        throw new Error(`${where}: building on ${set.color}`);
    }
    // With "Wilds need a property": a Multicolour Wild never sits alone in a set when another set (holding a card
    // that isn't a Multicolour Wild) could take it, as long as the player has anything else on the table.
    const isMulti = (c: { type: string; anyColor?: boolean }) => c.type === "property-wild" && !!c.anyColor;
    if (s.rules.wildsNeedAProperty !== false && p.properties.some((x) => x.cards.some((c) => !isMulti(c)))) {
      for (const set of p.properties) {
        if (set.cards.some((c) => !isMulti(c))) continue;
        const home = p.properties.find((o) => o !== set && !isSetFull(o) && o.cards.some((c) => !isMulti(c)));
        if (home) throw new Error(`${where}: idle Multicolour Wild (${p.id}) could join ${home.color}`);
      }
    }
    // never two incomplete sets of one colour (they must merge)
    const byColour = new Map<string, number>();
    for (const set of p.properties)
      if (!isSetComplete(set, s.rules)) byColour.set(set.color, (byColour.get(set.color) ?? 0) + 1);
    for (const [col, n] of byColour) if (n > 1) throw new Error(`${where}: ${n} incomplete ${col} sets for ${p.id}`);
  }
  if (s.turn.playsRemaining < 0 || s.turn.playsRemaining > 3)
    throw new Error(`${where}: plays ${s.turn.playsRemaining}`);
  if (s.status === "finished") {
    const w = s.players.find((p) => p.id === s.winnerId);
    if (!w || completeColors(w, s.rules).size < 3) throw new Error(`${where}: bogus winner`);
  }
}

describe("fuzz: random legal play never breaks the engine", () => {
  const rulesVariants = [
    { justSayNoCanBeCountered: true, confirmTakings: true },
    { justSayNoCanBeCountered: false, confirmTakings: true },
    { justSayNoCanBeCountered: true, confirmTakings: false },
  ];
  it("40 random games keep every invariant and always give the decision-maker a legal move", () => {
    let finished = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const n = 2 + (seed % 4);
      let s = createGame({
        mode: "pass-and-play",
        seed,
        players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, type: "human" as const, avatar: "red" })),
        rules: rulesVariants[seed % 3]!,
      });
      const rnd = makeRandom(seed * 31);
      let steps = 0;
      while (s.status === "playing" && steps < 4000) {
        const cmd = randomCommand(s, rnd);
        try {
          s = applyCommand(s, cmd);
        } catch (e) {
          throw new Error(
            `seed ${seed} step ${steps}: ${(e as Error).message} on ${JSON.stringify(cmd)} (phase ${s.turn.phase}, pending ${s.pending?.step})`,
            { cause: e },
          );
        }
        checkInvariants(s, `seed ${seed} step ${steps} after ${cmd.type}`);
        steps++;
      }
      if (s.status === "finished") finished++;
    }
    expect(finished).toBeGreaterThan(15);
  }, 120000);
});

/** Garbage-in: random (mostly illegal) commands must be rejected cleanly, never crash or corrupt state. */
describe("fuzz: illegal commands are rejected cleanly", () => {
  it("random commands either fail with a rule error or leave every invariant intact", () => {
    const colors = Object.keys(PROPERTY_GROUPS);
    for (let seed = 1; seed <= 12; seed++) {
      let s = createGame({
        mode: "pass-and-play",
        seed: seed * 7,
        players: [0, 1, 2].map((i) => ({ name: `P${i + 1}`, type: "human" as const, avatar: "red" })),
      });
      const rnd = makeRandom(seed * 101);
      const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
      for (let step = 0; step < 600 && s.status === "playing"; step++) {
        if (rnd() < 0.6) {
          s = applyCommand(s, randomCommand(s, rnd)); // keep the game moving legally
          checkInvariants(s, `seed ${seed} step ${step} (legal)`);
          continue;
        }
        const cardIds = allCards(s).map((c) => c.id);
        const setIds = s.players.flatMap((p) => p.properties.map((x) => x.id));
        const pid = pick(s.players).id;
        const cid = pick(cardIds);
        const tid = pick(s.players).id;
        const sid = setIds.length ? pick(setIds) : "set-none";
        const color = pick(colors) as never;
        const cmd = pick<Command>([
          { type: "BANK", playerId: pid, cardId: cid },
          { type: "PLAY_PROPERTY", playerId: pid, cardId: cid, color, setId: sid },
          { type: "PLAY_BUILDING", playerId: pid, cardId: cid, setId: sid },
          { type: "PLAY_DEBT_COLLECTOR", playerId: pid, cardId: cid, targetId: tid },
          { type: "PLAY_SLY_DEAL", playerId: pid, cardId: cid, targetId: tid, targetCardId: pick(cardIds) },
          {
            type: "PLAY_FORCED_DEAL",
            playerId: pid,
            cardId: cid,
            targetId: tid,
            giveCardId: pick(cardIds),
            takeCardId: pick(cardIds),
          },
          { type: "PLAY_DEAL_BREAKER", playerId: pid, cardId: cid, targetId: tid, setId: sid },
          { type: "PLAY_RENT", playerId: pid, cardId: cid, color, doubleCardIds: [pick(cardIds)], targetId: tid },
          { type: "MOVE_PROPERTY", playerId: pid, cardId: cid, toSetId: sid },
          { type: "MOVE_PROPERTY", playerId: pid, cardId: cid, color },
          { type: "MOVE_BUILDING", playerId: pid, cardId: cid, toSetId: sid },
          { type: "RESPOND_JUST_SAY_NO", playerId: pid, cardId: cid },
          { type: "DECLINE_RESPONSE", playerId: pid },
          { type: "PAY", playerId: pid, cardIds: [cid, pick(cardIds)] },
          { type: "DISCARD", playerId: pid, cardIds: [cid] },
          { type: "END_TURN", playerId: pid },
          { type: "DRAW", playerId: pid },
          { type: "PLAY_PASS_GO", playerId: pid, cardId: cid },
          { type: "PLAY_BIRTHDAY", playerId: pid, cardId: cid },
        ]);
        const r = tryApplyCommand(s, cmd); // throws only for non-rule errors = a real bug
        if (r.ok) {
          s = r.state;
          checkInvariants(s, `seed ${seed} step ${step} after surprise ${cmd.type}`);
        }
      }
    }
  }, 120000);
});
