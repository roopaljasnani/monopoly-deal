import { useEffect, useRef, useState } from "react";
import { cardOwners, cardsChangedOwner, prefersReducedMotion } from "../components/game/CardFlight";
import { getDecisionMaker } from "../game/engine/selectors";
import type { GameState } from "../game/types/game.types";
import { getViewerId, useGameStore } from "../store/gameStore";

/**
 * Who is looking at this screen, and who has to act.
 *
 * Pass & Play hides the table the instant the device should change hands. When cards changed owner at
 * that moment (a payment, a steal) the previous player's view is held for a second so they can be seen
 * crossing the table.
 */
export function useViewer(game: GameState | null) {
  const readyId = useGameStore((s) => s.readyPlayerId);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const dm = game ? getDecisionMaker(game) : null;
  const viewerId = game ? getViewerId(game, readyId, localPlayerId) : null;

  const lastViewer = useRef<string | null>(null);
  if (viewerId) lastViewer.current = viewerId;
  const [holdViewer, setHoldViewer] = useState<string | null>(null);
  const ownersRef = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (!game) return;
    const next = cardOwners(game);
    const prev = ownersRef.current;
    ownersRef.current = next;
    if (viewerId) {
      setHoldViewer(null);
      return;
    }
    if (prev && cardsChangedOwner(prev, next) && lastViewer.current && !prefersReducedMotion()) {
      setHoldViewer(lastViewer.current);
      const t = window.setTimeout(() => setHoldViewer(null), 1100);
      return () => window.clearTimeout(t);
    }
  }, [game, viewerId]);

  const shownId = viewerId ?? holdViewer;
  const me = game && shownId ? game.players.find((p) => p.id === shownId) : undefined;
  return { dm, viewerId, me };
}
