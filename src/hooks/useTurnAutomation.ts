import { useEffect } from "react";
import { generateMoves } from "../game/engine/legalMoves";
import type { GameState, Player } from "../game/types/game.types";
import { HAND_LIMIT } from "../game/types/game.types";
import { useGameStore } from "../store/gameStore";

const DRAW_DELAY_MS = 1100;
const END_DELAY_MS = 1600;
const BLIND_END_DELAY_MS = 400;

interface Args {
  game: GameState | null;
  /** The player whose table is on screen (undefined while the Pass & Play gate is up). */
  me: Player | undefined;
  /** Whoever has to act right now. */
  decisionMaker: Player | null;
}

/**
 * The bits of a turn nobody should have to click through: drawing at the start, and ending the turn once
 * the plays are used up (or the hand is empty). Moving a Wild, House or Hotel is free and still allowed
 * after the last play, so the turn stays open only while something can still be moved.
 */
export function useTurnAutomation({ game, me, decisionMaker: dm }: Args) {
  const dispatch = (cmd: Parameters<ReturnType<typeof useGameStore.getState>["dispatch"]>[0]) =>
    useGameStore.getState().dispatch(cmd);

  const active = game?.players[game.activePlayerIndex];
  const idle = !!game && game.status === "playing" && !game.pending;

  // Turn start: draw after a short "drawing" message so the player sees what happened.
  const autoDraw = idle && !!me && game.turn.phase === "draw" && active?.id === me.id && dm?.id === me.id;
  const drawCount = me && me.hand.length === 0 ? 5 : 2;
  useEffect(() => {
    if (!autoDraw || !me) return;
    const t = window.setTimeout(() => dispatch({ type: "DRAW", playerId: me.id }), DRAW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [autoDraw, me?.id, game?.turn.turnNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const playsAreSpent =
    !!game && !!active && (game.turn.playsRemaining <= 0 || (active.hand.length === 0 && game.turn.cardsPlayed > 0));
  const rearrangeOpen =
    idle &&
    game.turn.phase === "play" &&
    playsAreSpent &&
    !!active &&
    generateMoves(game, active.id).some((m) => m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING");
  const freeRearrange = rearrangeOpen && !!me && active?.id === me.id && dm?.id === me.id;

  const autoEnd =
    idle &&
    !!me &&
    game.turn.phase === "play" &&
    playsAreSpent &&
    active?.id === me.id &&
    dm?.id === me.id &&
    !freeRearrange;
  useEffect(() => {
    if (!autoEnd || !me) return;
    const t = window.setTimeout(() => dispatch({ type: "END_TURN", playerId: me.id }), END_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [autoEnd, me?.id, game?.turn.turnNumber, game?.history.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pass & Play: the active player used their last play on something another player had to answer (rent,
  // a deal…). Once that is settled, don't hand the device back just to press "End turn": finish the turn
  // for them – but only when nothing needs discarding, which would need their hand.
  const autoEndBlind =
    idle &&
    !me &&
    game.turn.phase === "play" &&
    playsAreSpent &&
    !!active &&
    active.hand.length <= HAND_LIMIT &&
    dm?.id === active.id &&
    !rearrangeOpen;
  useEffect(() => {
    if (!autoEndBlind || !active) return;
    const t = window.setTimeout(() => dispatch({ type: "END_TURN", playerId: active.id }), BLIND_END_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [autoEndBlind, active?.id, game?.turn.turnNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  return { drawCount, rearrangeOpen, freeRearrange, autoEnd };
}
