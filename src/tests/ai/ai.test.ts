import { chooseCommand } from "../../game/ai/chooseMove";
import { choosePayment } from "../../game/ai/choosePayment";
import { generateMoves } from "../../game/ai/generateMoves";
import { createGame } from "../../game/engine/createGame";
import { applyCommand } from "../../game/engine/gameReducer";
import { validatePayment } from "../../game/engine/payments";
import { getDecisionMakerId } from "../../game/engine/selectors";
import { redactForPlayer } from "../../game/engine/view";
import type { Difficulty, GameState } from "../../game/types/game.types";
import { makeRandom } from "../../utils/shuffle";
import { allCards, cardId, run, scenario } from "../helpers";

function newAIGame(difficulties: Difficulty[], seed: number): GameState {
  return createGame({
    mode: "computer",
    seed,
    players: difficulties.map((d, i) => ({ name: `Bot ${i + 1}`, type: "ai" as const, difficulty: d, avatar: "red" })),
  });
}

function playToEnd(initial: GameState, seed: number, maxSteps = 6000) {
  let state = initial;
  const rng = makeRandom(seed);
  let steps = 0;
  while (state.status === "playing" && steps < maxSteps) {
    const id = getDecisionMakerId(state)!;
    const player = state.players.find((p) => p.id === id)!;
    const cmd = chooseCommand(state, id, player.difficulty ?? "medium", rng);
    if (!cmd) throw new Error(`AI ${id} produced no command in phase ${state.turn.phase}`);
    state = applyCommand(state, cmd); // throws if the AI ever makes an illegal move
    steps++;
    if (steps % 200 === 0) {
      const cards = allCards(state);
      expect(cards).toHaveLength(106);
      expect(new Set(cards.map((c) => c.id)).size).toBe(106);
    }
  }
  return { state, steps };
}

describe("AI plays legal, complete games", () => {
  const cases: [Difficulty[], number][] = [
    [["easy", "easy"], 1],
    [["medium", "medium"], 2],
    [["hard", "hard"], 3],
    [["easy", "medium", "hard"], 4],
    [["hard", "medium", "easy", "hard"], 5],
    [["medium", "hard", "easy", "medium", "hard"], 6],
  ];
  it.each(cases)("finishes a game with %j (seed %i) without an illegal move", (difficulties, seed) => {
    const { state, steps } = playToEnd(newAIGame(difficulties, seed), seed * 17);
    expect(state.status).toBe("finished");
    expect(state.winnerId).toBeDefined();
    expect(steps).toBeLessThan(6000);
  }, 60000);

  it("harder bots beat easier bots more often than not", () => {
    let hardWins = 0;
    let easyWins = 0;
    for (let seed = 100; seed < 112; seed++) {
      const g = newAIGame(seed % 2 === 0 ? ["hard", "easy"] : ["easy", "hard"], seed);
      const { state } = playToEnd(g, seed);
      const winner = state.players.find((p) => p.id === state.winnerId);
      if (winner?.difficulty === "hard") hardWins++;
      if (winner?.difficulty === "easy") easyWins++;
    }
    expect(hardWins).toBeGreaterThan(easyWins);
  }, 120000);
});

describe("AI information hiding", () => {
  it("never receives other players' hands or the deck order", () => {
    const g = newAIGame(["hard", "medium", "easy"], 9);
    const view = redactForPlayer(g, "p1");
    expect(view.players[0]!.hand.map((c) => c.id)).toEqual(g.players[0]!.hand.map((c) => c.id));
    for (const p of view.players.slice(1)) expect(p.hand.every((c) => c.type === "hidden")).toBe(true);
    expect(view.drawPile.every((c) => c.type === "hidden")).toBe(true);
    expect(view.players[1]!.hand).toHaveLength(5);
  });

  it("makes identical decisions no matter what the hidden cards actually are", () => {
    // Play a few turns, then swap the hidden cards around and verify the AI's choice is unchanged.
    let g = newAIGame(["hard", "hard", "hard"], 21);
    const rng = makeRandom(5);
    for (let i = 0; i < 40 && g.status === "playing"; i++) {
      const id = getDecisionMakerId(g)!;
      g = applyCommand(g, chooseCommand(g, id, "hard", rng)!);
    }
    const id = getDecisionMakerId(g)!;
    const scrambled = structuredClone(g);
    // reverse the draw pile and swap two opponents' hands
    scrambled.drawPile.reverse();
    const others = scrambled.players.filter((p) => p.id !== id);
    if (others.length >= 2 && others[0]!.hand.length === others[1]!.hand.length) {
      const tmp = others[0]!.hand;
      others[0]!.hand = others[1]!.hand;
      others[1]!.hand = tmp;
    }
    scrambled.rngState = 12345;
    const a = chooseCommand(g, id, "hard", makeRandom(77));
    const b = chooseCommand(scrambled, id, "hard", makeRandom(77));
    expect(b).toEqual(a);
  });
});

describe("AI decisions", () => {
  it("completes a set when it can", () => {
    const s = scenario({
      hands: { p1: ["property-brown-2", "money-1", "money-2"] },
      sets: { p1: [{ color: "brown", cards: ["property-brown-1"] }] },
    });
    for (const d of ["medium", "hard"] as const) {
      const cmd = chooseCommand(s, "p1", d, makeRandom(3));
      expect(cmd).toMatchObject({ type: "PLAY_PROPERTY", cardId: cardId(s, "p1", "property-brown-2") });
    }
  });

  it("plays the winning card", () => {
    const s = scenario({
      hands: { p1: ["money-10", "property-dark-blue-2"] },
      sets: {
        p1: [
          { color: "brown", cards: ["property-brown-1", "property-brown-2"] },
          { color: "utility", cards: ["property-utility-1", "property-utility-2"] },
          { color: "dark-blue", cards: ["property-dark-blue-1"] },
        ],
      },
    });
    for (const d of ["easy", "medium", "hard"] as const) {
      expect(chooseCommand(s, "p1", d, makeRandom(8))).toMatchObject({ type: "PLAY_PROPERTY", cardId: cardId(s, "p1", "property-dark-blue-2") });
    }
  });

  it("uses Deal Breaker on a complete set (hard)", () => {
    const s = scenario({
      hands: { p1: ["action-deal-breaker"] },
      sets: { p2: [{ color: "dark-blue", cards: ["property-dark-blue-1", "property-dark-blue-2"] }] },
    });
    expect(chooseCommand(s, "p1", "hard", makeRandom(1))).toMatchObject({ type: "PLAY_DEAL_BREAKER" });
  });

  it("ends its turn when it has nothing worthwhile to do", () => {
    const s = scenario({ hands: { p1: ["action-just-say-no"] } });
    expect(chooseCommand(s, "p1", "hard", makeRandom(1))).toMatchObject({ type: "END_TURN" });
  });

  it("generates only legal moves", () => {
    const g = newAIGame(["hard", "hard", "hard"], 33);
    let state = g;
    const rng = makeRandom(1);
    for (let i = 0; i < 60 && state.status === "playing"; i++) {
      const id = getDecisionMakerId(state)!;
      if (state.turn.phase === "play" && !state.pending) {
        for (const m of generateMoves(state, id)) expect(() => applyCommand(state, m)).not.toThrow();
      }
      state = applyCommand(state, chooseCommand(state, id, "hard", rng)!);
    }
  });

  it("pays debts only with bank/property cards and covers the amount", () => {
    const s = scenario({
      hands: { p1: ["action-debt-collector"], p2: ["money-10"] },
      bank: { p2: ["money-1", "money-3", "money-4"] },
      sets: { p2: [{ color: "brown", cards: ["property-brown-1"] }, { color: "red", cards: ["property-red-1", "property-red-2"] }] },
    });
    const pending = run(s, { type: "PLAY_DEBT_COLLECTOR", playerId: "p1", cardId: cardId(s, "p1", "action-debt-collector"), targetId: "p2" });
    for (const d of ["easy", "medium", "hard"] as const) {
      const ids = choosePayment(pending, "p2", 5, d, makeRandom(2));
      expect(() => validatePayment(pending.players[1]!, ids, 5)).not.toThrow();
      expect(ids).not.toContain(cardId(s, "p2", "money-10"));
    }
    // Hard pays with plain money rather than breaking properties when it can.
    const hard = choosePayment(pending, "p2", 5, "hard", makeRandom(2));
    const bankIds = pending.players[1]!.bank.map((c) => c.id);
    expect(hard.every((id) => bankIds.includes(id))).toBe(true);
  });

  it("responds to a threat with Just Say No when the stake is high (hard)", () => {
    const s = scenario({
      hands: { p1: ["action-deal-breaker"], p2: ["action-just-say-no"] },
      sets: { p2: [{ color: "dark-blue", cards: ["property-dark-blue-1", "property-dark-blue-2"] }] },
    });
    const pending = run(s, {
      type: "PLAY_DEAL_BREAKER",
      playerId: "p1",
      cardId: cardId(s, "p1", "action-deal-breaker"),
      targetId: "p2",
      setId: s.players[1]!.properties[0]!.id,
    });
    expect(chooseCommand(pending, "p2", "hard", makeRandom(1))).toMatchObject({ type: "RESPOND_JUST_SAY_NO" });
  });

  it("discards its least valuable cards", () => {
    const refs = ["money-10", "action-pass-go#1", "money-1", "property-red-1", "money-5", "action-just-say-no", "money-4", "money-3", "action-deal-breaker"];
    let s = scenario({ hands: { p1: refs } });
    s = run(s, { type: "END_TURN", playerId: "p1" });
    const cmd = chooseCommand(s, "p1", "hard", makeRandom(1))!;
    expect(cmd.type).toBe("DISCARD");
    const discarded = (cmd as { cardIds: string[] }).cardIds.map((id) => s.players[0]!.hand.find((c) => c.id === id)!.definitionId);
    expect(discarded).toEqual(expect.arrayContaining(["action-pass-go"]));
  });

  it("returns null when it is not the player's decision", () => {
    const s = scenario({ hands: { p1: ["money-1"] } });
    expect(chooseCommand(s, "p2", "hard", makeRandom(1))).toBeNull();
  });
});
