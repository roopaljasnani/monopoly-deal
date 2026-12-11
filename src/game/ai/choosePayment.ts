import type { Card } from "../types/card.types";
import type { Difficulty, GameState } from "../types/game.types";
import { locateOnTable } from "../engine/properties";
import { lossIfRemoved } from "./positionValue";

interface Asset {
  card: Card;
  cost: number;
}

/**
 * Chooses which table cards to pay a debt with. The AI never looks at its hand (it isn't payable)
 * and never at anyone else's cards. Medium/Hard minimise the strategic loss with a small knapsack
 * search; Easy mostly hands over money.
 */
export function choosePayment(
  state: GameState,
  debtorId: string,
  amount: number,
  difficulty: Difficulty,
  random: () => number,
): string[] {
  const debtor = state.players.find((p) => p.id === debtorId)!;
  const assets: Asset[] = [];
  const consider = (card: Card) => {
    if (card.value <= 0) return; // worthless for payment
    const loc = locateOnTable(debtor, card.id);
    if (loc?.where === "house" && loc.set?.hotel) return; // Hotel must go first; skip for simplicity
    const strategic = loc?.where === "bank" ? 0 : lossIfRemoved(debtor, card.id, state.rules);
    const weight = difficulty === "hard" ? 1 : difficulty === "medium" ? 0.6 : 0.1;
    const jitter = difficulty === "easy" ? random() * 2 : 0;
    assets.push({ card, cost: card.value + strategic * weight + jitter });
  };
  for (const c of debtor.bank) consider(c);
  for (const set of debtor.properties) {
    for (const c of set.cards) consider(c);
    if (set.house) consider(set.house);
    if (set.hotel) consider(set.hotel);
  }

  const picked = cheapestCover(assets, amount);
  if (picked) return picked;

  // Fallback: largest values first until the debt is covered (or everything is paid).
  const sorted = [...assets].sort((a, b) => b.card.value - a.card.value);
  const ids: string[] = [];
  let total = 0;
  for (const a of sorted) {
    if (total >= amount) break;
    ids.push(a.card.id);
    total += a.card.value;
  }
  return ids;
}

/** Min-cost subset whose value sum reaches `amount` (sums are capped, so over-payment costs extra). */
function cheapestCover(assets: Asset[], amount: number): string[] | null {
  const INF = Number.POSITIVE_INFINITY;
  const cost: number[] = Array<number>(amount + 1).fill(INF);
  const choice: string[][] = Array.from({ length: amount + 1 }, () => []);
  cost[0] = 0;
  for (const { card, cost: c } of assets) {
    for (let j = amount; j >= 0; j--) {
      const from = cost[j];
      if (from === undefined || from === INF) continue;
      const to = Math.min(amount, j + card.value);
      const candidate = from + c;
      if (candidate < (cost[to] ?? INF) && !(choice[j] ?? []).includes(card.id)) {
        // iterate downward so each item is used once per pass
        if (to === j) continue;
        cost[to] = candidate;
        choice[to] = [...(choice[j] ?? []), card.id];
      }
    }
  }
  return cost[amount] === INF ? null : (choice[amount] ?? null);
}
