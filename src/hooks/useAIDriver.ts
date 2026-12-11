import { useEffect } from "react";
import { chooseCommand } from "../game/ai/chooseMove";
import { payableCards } from "../game/engine/payments";
import { getDecisionMaker } from "../game/engine/selectors";
import { AI_DELAY_MS, useSettings } from "../store/settingsStore";
import { useGameStore } from "../store/gameStore";

/**
 * AI orchestration. The engine knows nothing about time: this hook is what paces AI players,
 * asking the AI for one command at a time and dispatching it after a short delay so humans can follow.
 */
export function useAIDriver(): void {
  const game = useGameStore((s) => s.game);
  const dispatch = useGameStore((s) => s.dispatch);
  const aiSpeed = useSettings((s) => s.aiSpeed);
  const isGuest = useGameStore((s) => s.remote !== null); // online guests never drive the computer players – the host does

  useEffect(() => {
    if (!game || game.status !== "playing" || isGuest) return;
    const dm = getDecisionMaker(game);
    if (!dm || dm.type !== "ai") return;

    const base = AI_DELAY_MS[aiSpeed];
    // Mechanical steps (drawing) are quicker than "thinking" steps.
    const delay = game.turn.phase === "draw" && !game.pending ? base * 0.6 : base;
    const timer = window.setTimeout(() => {
      const cmd = chooseCommand(game, dm.id, dm.difficulty ?? "medium");
      if (cmd) {
        const ok = dispatch(cmd);
        if (!ok) {
          // Should never happen; fall back to the safest legal progress so the game can't stall.
          const payer = useGameStore.getState().game?.players.find((p) => p.id === dm.id);
          dispatch(
            game.pending
              ? game.pending.step === "response"
                ? { type: "DECLINE_RESPONSE", playerId: dm.id }
                : { type: "PAY", playerId: dm.id, cardIds: payer ? payableCards(payer).map((c) => c.id) : [] }
              : { type: "END_TURN", playerId: dm.id },
          );
        }
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [game, dispatch, aiSpeed, isGuest]);
}
