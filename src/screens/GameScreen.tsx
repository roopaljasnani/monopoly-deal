import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { playSound } from "../audio/sound";
import { Card } from "../components/Card/Card";
import {
  ClaimSentence,
  DiscardModal,
  HistoryPanel,
  MoveWildModal,
  PaymentModal,
  PrivacyScreen,
  ResponseModal,
} from "../components/game/Dialogs";
import { PlayPanel } from "../components/game/PlayPanel";
import { HandCard } from "../components/game/HandCard";
import { DndProvider, type Dragging, type Zone } from "../components/game/dnd";
import { resolveDrop } from "../components/game/dropRules";
import { PlayZone } from "../components/game/PlayZone";
import { PlayerPanel } from "../components/game/PlayerPanel";
import { CardFlights } from "../components/game/CardFlight";
import { playerById, recapForTurnStart } from "../components/game/helpers";
import { Modal } from "../components/ui/Modal";
import { generateMoves } from "../game/engine/legalMoves";
import { quickPlay } from "../game/engine/quickPlay";
import type { Command } from "../game/types/command.types";
import type { Card as CardModel } from "../game/types/card.types";
import { PLAYS_PER_TURN } from "../game/types/game.types";
import { useAIDriver } from "../hooks/useAIDriver";
import { useFreshCards } from "../hooks/useFreshCards";
import { useGameSounds } from "../hooks/useGameSounds";
import { useToast } from "../hooks/useToast";
import { useTurnAutomation } from "../hooks/useTurnAutomation";
import { useViewer } from "../hooks/useViewer";
import { useGameStore } from "../store/gameStore";
import { useSettings } from "../store/settingsStore";
import { OnlineStatus } from "../components/game/OnlineStatus";
import { useOnlineStore } from "../online/onlineStore";

export function GameScreen() {
  const navigate = useNavigate();
  const game = useGameStore((s) => s.game);
  const confirmReady = useGameStore((s) => s.confirmReady);
  const dispatch = useGameStore((s) => s.dispatch);
  const lastError = useGameStore((s) => s.lastError);
  const clearError = useGameStore((s) => s.clearError);
  const sound = useSettings((s) => s.soundEnabled);
  const setSettings = useSettings((s) => s.set);
  useAIDriver();
  useGameSounds(game);

  // A reloaded online host has the game but no open room yet: bring the room back so guests can reconnect.
  const onlineRole = useOnlineStore((o) => o.role);
  const resumeOnline = useOnlineStore((o) => o.resume);
  useEffect(() => {
    if (game?.mode === "online" && game.status === "playing" && !onlineRole) void resumeOnline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wildId, setWildId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { toast, showToast } = useToast();
  useEffect(() => {
    if (!lastError) return;
    showToast(lastError);
    clearError();
  }, [lastError, showToast, clearError]);

  const { dm, me } = useViewer(game);
  const { drawCount, rearrangeOpen, freeRearrange, autoEnd } = useTurnAutomation({ game, me, decisionMaker: dm });
  const freshIds = useFreshCards(me?.hand);

  useEffect(() => {
    // Close card pickers whenever the situation changes under them.
    if (game?.pending || game?.turn.phase !== "play") {
      setSelectedId(null);
      setWildId(null);
    }
  }, [game?.pending, game?.turn.phase, game?.turn.turnNumber]);

  const opponents = useMemo(() => {
    if (!game || !me) return [];
    const i = game.players.findIndex((p) => p.id === me.id);
    return [...game.players.slice(i + 1), ...game.players.slice(0, i)];
  }, [game, me]);

  if (!game) return <Navigate to="/" replace />;
  if (game.status === "finished") return <Navigate to="/over" replace />;
  if (!dm) return <Navigate to="/" replace />;

  if (!me) {
    const active = game.players[game.activePlayerIndex]!;
    let reason: string | undefined;
    if (game.pending) {
      reason =
        game.pending.step === "payment"
          ? `${dm.name} needs to pay a debt.`
          : game.pending.chain.length > 0
            ? `${dm.name}: ${playerById(game, game.pending.chain[game.pending.chain.length - 1]!.playerId).name} played Just Say No on ${game.pending.actorId === dm.id ? "your" : "the"} ${game.pending.label}.`
            : `${dm.name} may respond to ${playerById(game, game.pending.actorId).name}'s ${game.pending.label}.`;
    } else if (dm.id === active.id) {
      reason = rearrangeOpen ? `${dm.name} can still move a Wild, House or Hotel.` : `It's ${dm.name}'s turn.`;
    }
    return <PrivacyScreen player={dm} reason={reason} onReady={() => confirmReady(dm.id)} />;
  }

  const active = game.players[game.activePlayerIndex]!;
  const iDecide = dm.id === me.id;
  const myTurn = iDecide && active.id === me.id && !game.pending;
  const phase = game.turn.phase;
  const canDraw = myTurn && phase === "draw";
  const canPlay = myTurn && phase === "play";
  const noPlaysLeft = canPlay && game.turn.playsRemaining <= 0;
  // Legal moves are worked out lazily, once per render, and only if something needs them.
  let moveCache: Command[] | null = null;
  const getMoves = () => (moveCache ??= generateMoves(game, me.id));
  const selected = me.hand.find((c) => c.id === selectedId) ?? null;
  const wild = wildId ? (me.properties.flatMap((s) => s.cards).find((c) => c.id === wildId) ?? null) : null;
  const top = game.discardPile.at(-1);
  const pending = game.pending;

  // On a fresh turn, remind the player what the others did while they waited.
  const recap =
    myTurn && phase !== "discard" && game.turn.cardsPlayed === 0 && !pending ? recapForTurnStart(game, me.id) : [];

  const status = (() => {
    if (pending) {
      const claim = pending.claims[pending.claimIndex];
      const actor = playerById(game, pending.actorId);
      if (pending.step === "payment") return `${dm.name} must pay ${actor.name}.`;
      return `${actor.name} played ${pending.label}${claim ? ` – ${dm.name} may respond…` : ""}`;
    }
    if (!myTurn) return dm.type === "ai" ? `${dm.name} is thinking…` : `${dm.name}'s turn`;
    if (phase === "draw") return `Your turn – drawing ${drawCount} cards…`;
    if (phase === "discard") return "Discard down to 7 cards.";
    if (me.hand.length === 0) {
      if (freeRearrange) return "You can still move Wilds or buildings, then end your turn.";
      return "No cards left to play – ending your turn…";
    }
    return game.turn.playsRemaining > 0
      ? `Pick a card to play – ${game.turn.playsRemaining} of ${PLAYS_PER_TURN} plays left.`
      : freeRearrange
        ? `All ${PLAYS_PER_TURN} plays are used. Move a Wild, House or Hotel, or end your turn.`
        : `That's all ${PLAYS_PER_TURN} plays – ending your turn…`;
  })();

  const onHandClick = (c: CardModel) => {
    if (!canPlay) {
      if (myTurn && phase === "draw") showToast("Drawing your cards…");
      return;
    }
    if (noPlaysLeft) {
      showToast(`You've used all ${PLAYS_PER_TURN} plays.`);
      return;
    }
    // A single obvious play (money, a plain property, a stranded House/Hotel, a winning Wild) is made
    // straight away; anything with a choice opens the panel.
    const quick = quickPlay(game, me.id, c, getMoves());
    if (quick && dispatch(quick)) {
      setSelectedId(null);
      return;
    }
    playSound("click");
    setSelectedId(c.id === selectedId ? null : c.id);
  };

  const endTurn = () => {
    if (dispatch({ type: "END_TURN", playerId: me.id })) setConfirmEnd(false);
  };

  // ---------- drag & drop (hand -> table, table wild -> other set). Tap/click still works everywhere. ----------
  const resolve = (d: Dragging, z: Zone) => resolveDrop(me, getMoves(), canPlay, d, z);
  const canDrop = (d: Dragging, z: Zone) => resolve(d, z) !== null;
  const onDrop = (d: Dragging, z: Zone) => {
    const r = resolve(d, z);
    if (!r) return;
    if (r === "panel") setSelectedId(d.cardId);
    else if (r === "move-wild") setWildId(d.cardId);
    else dispatch(r);
  };

  // Dragging a card somewhere it can't go would otherwise just snap back in silence.
  const onDropRefused = (d: Dragging) => {
    if (d.from !== "table") return;
    const moves = getMoves().filter(
      (m) => (m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING") && m.cardId === d.cardId,
    );
    const card = me.properties.flatMap((x) => x.cards).find((c) => c.id === d.cardId);
    showToast(
      moves.length > 0
        ? "Drop it on one of your sets to move it."
        : card?.anyColor
          ? "The Multicolour Wild can't sit on its own – it needs another property to go on."
          : "That card has nowhere to go right now.",
    );
  };

  return (
    <DndProvider canDrop={canDrop} onDrop={onDrop} onDropRefused={onDropRefused}>
      <div className="game table-surface">
        <OnlineStatus />
        <header className="topbar">
          <button className="btn ghost small" onClick={() => navigate("/")} aria-label="Menu">
            ☰ Menu
          </button>
          <div className="turn-info" aria-live="polite">
            <b>Turn {game.turn.turnNumber}</b> · {active.name}
            <span
              className="plays"
              role="status"
              aria-label={`${game.turn.playsRemaining} of ${PLAYS_PER_TURN} plays remaining`}
            >
              <span className="plays-label">Plays left</span>
              {Array.from({ length: PLAYS_PER_TURN }).map((_, i) => (
                <i key={i} className={i < game.turn.playsRemaining ? "on" : ""} />
              ))}
              <b>
                {game.turn.playsRemaining}/{PLAYS_PER_TURN}
              </b>
            </span>
          </div>
          <div className="top-actions">
            <button className="btn ghost small" onClick={() => setShowHistory(true)}>
              History
            </button>
            <button className="btn ghost small" onClick={() => navigate("/rules")}>
              Rules
            </button>
            <button
              className="btn ghost small"
              aria-pressed={sound}
              onClick={() => setSettings({ soundEnabled: !sound })}
              aria-label={sound ? "Mute sound" : "Unmute sound"}
            >
              {sound ? "🔊" : "🔇"}
            </button>
          </div>
        </header>

        <div className="table-scroll">
          <div className="opps">
            {opponents.map((p) => (
              <PlayerPanel
                key={p.id}
                player={p}
                game={game}
                isMe={false}
                isActive={active.id === p.id}
                isWaiting={dm.id === p.id && active.id !== p.id}
                setWidth={opponents.length > 2 ? 54 : 64}
                bankWidth={opponents.length > 2 ? 30 : 38}
              />
            ))}
          </div>

          <PlayZone>
            <div className="pile">
              <button
                data-pile="draw"
                className={`pile-draw ${canDraw ? "ready" : ""}`}
                disabled={!canDraw}
                onClick={() => dispatch({ type: "DRAW", playerId: me.id })}
                aria-label={`Draw pile, ${game.drawPile.length} cards. ${canDraw ? "Click to draw." : ""}`}
              >
                {game.drawPile[0] ? (
                  <Card card={game.drawPile[0]} faceDown width="var(--pile-w)" />
                ) : (
                  <div className="pile-empty" style={{ width: "var(--pile-w)" }} />
                )}
                <span className="pile-count">{game.drawPile.length}</span>
              </button>
              <div className="pile-label">Draw</div>
            </div>
            <div className="status-box">
              <div className={`status ${noPlaysLeft ? "status-done" : ""}`} role="status">
                {status}
              </div>
              <div className="center-buttons">
                {canDraw && (
                  <button className="btn primary draw-now" onClick={() => dispatch({ type: "DRAW", playerId: me.id })}>
                    <span className="spinner" aria-hidden /> Drawing {drawCount} cards… <small>(tap to skip)</small>
                  </button>
                )}
                {canPlay && !autoEnd && (
                  <button
                    className={`btn green ${noPlaysLeft ? "large end-pulse" : ""}`}
                    onClick={() => (game.turn.playsRemaining > 0 ? setConfirmEnd(true) : endTurn())}
                  >
                    {noPlaysLeft ? "End turn ➜" : "End turn"}
                  </button>
                )}
              </div>
              {recap.length > 0 ? (
                <div className="recap" aria-label="Since your last turn">
                  <b>Since your last turn</b>
                  <ul>
                    {recap.slice(-5).map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="last-event">{game.history.at(-1)?.message}</div>
              )}
              {pending && pending.claims[pending.claimIndex] && (
                <div className="in-play" aria-label="Action in play">
                  {pending.cards.map((c) => (
                    <Card key={c.id} card={c} width={58} />
                  ))}
                  <span className="in-play-text">
                    <ClaimSentence game={game} actorId={pending.actorId} claim={pending.claims[pending.claimIndex]!} />
                  </span>
                </div>
              )}
            </div>
            <div className="pile">
              <div className="pile-discard">
                {top ? (
                  <Card card={top} width="var(--pile-w)" />
                ) : (
                  <div className="pile-empty" style={{ width: "var(--pile-w)" }} />
                )}
                <span className="pile-count">{game.discardPile.length}</span>
              </div>
              <div className="pile-label">Discard</div>
            </div>
          </PlayZone>

          <div className="mine-wrap">
            <PlayerPanel
              player={me}
              game={game}
              isMe
              isActive={active.id === me.id}
              isWaiting={false}
              setWidth={64}
              bankWidth={44}
              onSetCardClick={canPlay ? (c) => setWildId(c.id) : undefined}
            />
          </div>
        </div>

        <footer className="hand-bar">
          <div className="hand-label">
            Your hand · {me.hand.length} card{me.hand.length === 1 ? "" : "s"}
            {me.hand.length > 7 ? " (over limit)" : ""}
            {myTurn && phase === "play" && (
              <span className="hand-plays">
                {" "}
                · {game.turn.playsRemaining} of {PLAYS_PER_TURN} plays left ({game.turn.cardsPlayed} played)
              </span>
            )}
          </div>
          <div className="hand" role="list" aria-label="Your hand">
            {me.hand.length === 0 && (
              <div className="pp-none">
                Your hand is empty{canDraw ? " – you'll draw 5!" : " – you'll draw 5 at the start of your next turn"}
              </div>
            )}
            {me.hand.map((c) => (
              <HandCard
                key={c.id}
                card={c}
                selected={selectedId === c.id}
                canPlay={canPlay && !noPlaysLeft}
                fresh={freshIds.has(c.id)}
                onClick={() => onHandClick(c)}
              />
            ))}
          </div>
        </footer>

        <CardFlights game={game} boardVisible />
        {toast && (
          <div className="toast" role="alert">
            {toast}
          </div>
        )}
        {selected && canPlay && !noPlaysLeft && (
          <PlayPanel game={game} me={me} card={selected} onClose={() => setSelectedId(null)} />
        )}
        {wild && canPlay && <MoveWildModal game={game} me={me} card={wild} onClose={() => setWildId(null)} />}
        {iDecide && pending?.step === "response" && <ResponseModal game={game} me={me} />}
        {iDecide && pending?.step === "payment" && (
          <PaymentModal key={`${pending.id}:${pending.claimIndex}`} game={game} me={me} />
        )}
        {myTurn && phase === "discard" && <DiscardModal game={game} me={me} />}
        {showHistory && <HistoryPanel game={game} onClose={() => setShowHistory(false)} />}
        {confirmEnd && (
          <Modal
            label="End turn"
            title="End your turn?"
            onClose={() => setConfirmEnd(false)}
            footer={
              <>
                <button className="btn green" onClick={endTurn}>
                  End turn
                </button>
                <button className="btn ghost" onClick={() => setConfirmEnd(false)}>
                  Keep playing
                </button>
              </>
            }
          >
            <p>
              You still have {game.turn.playsRemaining} play{game.turn.playsRemaining === 1 ? "" : "s"} left this turn.
            </p>
          </Modal>
        )}
      </div>
    </DndProvider>
  );
}
