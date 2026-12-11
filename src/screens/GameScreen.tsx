import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { playSound } from "../audio/sound";
import { Card } from "../components/Card/Card";
import { ClaimSentence, DiscardModal, HistoryPanel, MoveWildModal, PaymentModal, PrivacyScreen, ResponseModal } from "../components/game/Dialogs";
import { PlayPanel } from "../components/game/PlayPanel";
import { HandCard } from "../components/game/HandCard";
import { DndProvider, useDropZone, type Dragging, type Zone } from "../components/game/dnd";
import { PlayerPanel } from "../components/game/PlayerPanel";
import { CardFlights, cardOwners, cardsChangedOwner, prefersReducedMotion } from "../components/game/CardFlight";
import { playerById, recapForTurnStart, winsGame } from "../components/game/helpers";
import { Modal } from "../components/ui/Modal";
import { generateMoves } from "../game/ai/generateMoves";
import { isSetFull } from "../game/engine/properties";
import { getDecisionMaker } from "../game/engine/selectors";
import type { Command } from "../game/types/command.types";
import type { Card as CardModel } from "../game/types/card.types";
import { PLAYS_PER_TURN } from "../game/types/game.types";
import { useAIDriver } from "../hooks/useAIDriver";
import { getViewerId, useGameStore } from "../store/gameStore";
import { useSettings } from "../store/settingsStore";
import { OnlineStatus } from "../components/game/OnlineStatus";
import { useOnlineStore } from "../online/onlineStore";

export function GameScreen() {
  const navigate = useNavigate();
  const game = useGameStore((s) => s.game);
  const readyId = useGameStore((s) => s.readyPlayerId);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const confirmReady = useGameStore((s) => s.confirmReady);
  const dispatch = useGameStore((s) => s.dispatch);
  const lastError = useGameStore((s) => s.lastError);
  const clearError = useGameStore((s) => s.clearError);
  const sound = useSettings((s) => s.soundEnabled);
  const setSettings = useSettings((s) => s.set);
  useAIDriver();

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
  const [toast, setToast] = useState<string | null>(null);

  // Sounds follow the event log so humans, AI and undo-free replays all sound the same.
  const lastSeq = useRef<number>(game?.history.at(-1)?.seq ?? 0);
  useEffect(() => {
    const ev = game?.history.at(-1);
    if (!ev || ev.seq === lastSeq.current) return;
    lastSeq.current = ev.seq;
    // "win" plays on the game-over screen. "info" (reshuffles, discards) stays quiet.
    const map = { draw: "draw", bank: "bank", property: "play", action: "play", payment: "coin", cancel: "no", turn: "turn" } as const;
    const soundName = map[ev.kind as keyof typeof map];
    if (soundName) playSound(soundName);
  }, [game?.history]);

  const toastTimer = useRef<number | undefined>(undefined);
  const showToast = (msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  useEffect(() => {
    if (!lastError) return;
    showToast(lastError);
    clearError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastError]);

  const dm = game ? getDecisionMaker(game) : null;
  const viewerId = game ? getViewerId(game, readyId, localPlayerId) : null;
  // Pass & Play hides the table the instant the device should change hands. Hold the previous
  // player's view briefly when cards changed owner, so they can be seen crossing the table.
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
      const id = lastViewer.current;
      setHoldViewer(id);
      const t = window.setTimeout(() => setHoldViewer(null), 1100);
      return () => window.clearTimeout(t);
    }
  }, [game, viewerId]);
  const shownId = viewerId ?? holdViewer;
  const me = game && shownId ? game.players.find((p) => p.id === shownId) : undefined;

  // Turn start: draw automatically after a short "drawing" message so the player sees what happened.
  const autoDraw =
    !!game && !!me && game.status === "playing" && !game.pending && game.turn.phase === "draw" &&
    game.players[game.activePlayerIndex]?.id === me.id && dm?.id === me.id;
  const drawCount = me && me.hand.length === 0 ? 5 : 2;
  useEffect(() => {
    if (!autoDraw || !me) return;
    const t = window.setTimeout(() => {
      useGameStore.getState().dispatch({ type: "DRAW", playerId: me.id });
    }, 1100);
    return () => window.clearTimeout(t);
  }, [autoDraw, me?.id, game?.turn.turnNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  // After the 3rd play (or when the hand is empty) the turn ends by itself. Moving a Wild, House or
  // Hotel is free and still allowed after those plays, so the turn stays open only while one can move.
  const activeForRearrange = game?.players[game.activePlayerIndex];
  const playsAreSpent =
    !!game && !!activeForRearrange &&
    (game.turn.playsRemaining <= 0 || (activeForRearrange.hand.length === 0 && game.turn.cardsPlayed > 0));
  const rearrangeOpen =
    !!game && !!activeForRearrange && game.status === "playing" && !game.pending && game.turn.phase === "play" &&
    playsAreSpent && generateMoves(game, activeForRearrange.id).some((m) => m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING");
  const freeRearrange = rearrangeOpen && !!me && activeForRearrange?.id === me.id && dm?.id === me.id;
  const autoEnd =
    !!game && !!me && game.status === "playing" && !game.pending && game.turn.phase === "play" &&
    playsAreSpent && game.players[game.activePlayerIndex]?.id === me.id && dm?.id === me.id && !freeRearrange;
  useEffect(() => {
    if (!autoEnd || !me) return;
    const t = window.setTimeout(() => {
      useGameStore.getState().dispatch({ type: "END_TURN", playerId: me.id });
    }, 1600);
    return () => window.clearTimeout(t);
  }, [autoEnd, me?.id, game?.turn.turnNumber, game?.history.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pass & Play: the active player used their last play on something another player had to answer
  // (rent, a deal…). Once that is settled, don't hand the device back just to press "End turn":
  // finish the turn for them (only when nothing needs discarding, which would need their hand).
  const activePlayer = game?.players[game.activePlayerIndex];
  const autoEndBlind =
    !!game && !me && game.status === "playing" && !game.pending && game.turn.phase === "play" &&
    playsAreSpent && !!activePlayer && activePlayer.hand.length <= 7 && dm?.id === activePlayer.id && !rearrangeOpen;
  useEffect(() => {
    if (!autoEndBlind || !activePlayer) return;
    const t = window.setTimeout(() => {
      useGameStore.getState().dispatch({ type: "END_TURN", playerId: activePlayer.id });
    }, 400);
    return () => window.clearTimeout(t);
  }, [autoEndBlind, activePlayer?.id, game?.turn.turnNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const seenCards = useRef<Set<string> | null>(null);
  const freshIds = new Set<string>();
  if (me) {
    if (seenCards.current && seenCards.current.size > 0) for (const c of me.hand) if (!seenCards.current.has(c.id)) freshIds.add(c.id);
  }
  useEffect(() => {
    seenCards.current = new Set(me?.hand.map((c) => c.id) ?? []);
  });

  useEffect(() => {
    // Close card pickers whenever the situation changes under them.
    if (game?.pending || game?.turn.phase !== "play") { setSelectedId(null); setWildId(null); }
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
      reason = game.pending.step === "payment"
        ? `${dm.name} needs to pay a debt.`
        : game.pending.chain.length > 0
          ? `${dm.name}: ${playerById(game, game.pending.chain[game.pending.chain.length - 1]!.playerId).name} played Just Say No on ${game.pending.actorId === dm.id ? "your" : "the"} ${game.pending.label}.`
          : `${dm.name} may respond to ${playerById(game, game.pending.actorId).name}'s ${game.pending.label}.`;
    } else if (dm.id === active.id) {
      reason = rearrangeOpen
        ? `${dm.name} can still move a Wild, House or Hotel.`
        : `It's ${dm.name}'s turn.`;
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
  const selected = me.hand.find((c) => c.id === selectedId) ?? null;
  const wild = wildId ? me.properties.flatMap((s) => s.cards).find((c) => c.id === wildId) ?? null : null;
  const top = game.discardPile.at(-1);
  const pending = game.pending;

  // On a fresh turn, remind the player what the others did while they waited.
  const recap = myTurn && phase !== "discard" && game.turn.cardsPlayed === 0 && !pending ? recapForTurnStart(game, me.id) : [];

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
      return "No cards left – drawing 5, then ending your turn…";
    }
    return game.turn.playsRemaining > 0
      ? `Pick a card to play – ${game.turn.playsRemaining} of ${PLAYS_PER_TURN} plays left.`
      : freeRearrange
        ? `All ${PLAYS_PER_TURN} plays are used. Move a Wild, House or Hotel, or end your turn.`
        : `That's all ${PLAYS_PER_TURN} plays – ending your turn…`;
  })();

  const onHandClick = (c: CardModel) => {
    if (!canPlay) { if (myTurn && phase === "draw") showToast("Drawing your cards…"); return; }
    if (noPlaysLeft) { showToast(`You've used all ${PLAYS_PER_TURN} plays.`); return; }
    // One obvious play: money -> bank, a plain property -> the table, and a House/Hotel with no set to
    // go on -> bank. Everything else opens the panel – in particular Rent, Sly Deal, Deal Breaker,
    // Forced Deal and Just Say No, which you may well be holding until they become playable.
    const mine = getMoves().filter((m) => "cardId" in m && m.cardId === c.id);
    const only =
      c.type === "money"
        ? mine.find((m) => m.type === "BANK")
        : c.type === "property"
        ? mine.find((m) => m.type === "PLAY_PROPERTY")
        : c.type === "house" || c.type === "hotel"
          ? mine.length > 0 && mine.every((m) => m.type === "BANK") ? mine[0] : undefined
          : undefined;
    // A Wild that wins the game on the spot: no colour question, just play it.
    if (!only && c.type === "property-wild") {
      const win = mine.find((m) => m.type === "PLAY_PROPERTY" && winsGame(game, me.id, m));
      if (win && dispatch(win)) { setSelectedId(null); return; }
    }
    if (only && dispatch(only)) { setSelectedId(null); return; }
    playSound("click");
    setSelectedId(c.id === selectedId ? null : c.id);
  };

  const endTurn = () => {
    if (dispatch({ type: "END_TURN", playerId: me.id })) setConfirmEnd(false);
  };

  // ---------- drag & drop (hand -> table, table wild -> other set). Tap/click still works everywhere. ----------
  let moveCache: Command[] | null = null;
  const getMoves = () => (moveCache ??= generateMoves(game, me.id));
  type Drop = Command | "panel" | "move-wild" | null;
  const resolveDrop = (d: Dragging, z: Zone): Drop => {
    if (!canPlay) return null;
    const ms = getMoves();
    if (d.from === "hand") {
      const card = me.hand.find((c) => c.id === d.cardId);
      if (!card) return null;
      const mine = ms.filter((m) => "cardId" in m && m.cardId === card.id);
      const play = mine.filter((m) => m.type === "PLAY_PROPERTY");
      const build = mine.filter((m) => m.type === "PLAY_BUILDING");
      if (z.kind === "bank") return mine.find((m) => m.type === "BANK") ?? null;
      if (z.kind === "play") return mine.length ? "panel" : null;
      if (z.kind === "properties") {
        if (card.type === "property") return play[0] ?? null;
        if (card.type === "property-wild") return play.length ? "panel" : null;
        if (card.type === "house" || card.type === "hotel") return build.length ? "panel" : null;
        return null;
      }
      const set = me.properties.find((x) => x.id === z.setId);
      if (!set) return null;
      if (card.type === "property" || card.type === "property-wild") {
        if (isSetFull(set)) return null;
        const m = play.find((x) => x.type === "PLAY_PROPERTY" && (card.type === "property" ? card.colors?.[0] === set.color : x.color === set.color));
        return m && m.type === "PLAY_PROPERTY" ? { ...m, setId: set.id } : null;
      }
      return build.find((x) => x.type === "PLAY_BUILDING" && x.setId === set.id) ?? null;
    }
    // a Wild or building that is already on the table
    const moves = ms.filter((m) => (m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING") && m.cardId === d.cardId);
    if (z.kind === "set") return moves.find((m) => (m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING") && m.toSetId === z.setId) ?? null;
    if (z.kind === "properties") return moves.length ? "move-wild" : null;
    return null;
  };
  const canDrop = (d: Dragging, z: Zone) => resolveDrop(d, z) !== null;
  const onDrop = (d: Dragging, z: Zone) => {
    const r = resolveDrop(d, z);
    if (!r) return;
    if (r === "panel") setSelectedId(d.cardId);
    else if (r === "move-wild") setWildId(d.cardId);
    else dispatch(r);
  };

  return (
    <DndProvider canDrop={canDrop} onDrop={onDrop}>
    <div className="game table-surface">
      <OnlineStatus />
      <header className="topbar">
        <button className="btn ghost small" onClick={() => navigate("/")} aria-label="Menu">☰ Menu</button>
        <div className="turn-info" aria-live="polite">
          <b>Turn {game.turn.turnNumber}</b> · {active.name}
          <span className="plays" role="status" aria-label={`${game.turn.playsRemaining} of ${PLAYS_PER_TURN} plays remaining`}>
            <span className="plays-label">Plays left</span>
            {Array.from({ length: PLAYS_PER_TURN }).map((_, i) => <i key={i} className={i < game.turn.playsRemaining ? "on" : ""} />)}
            <b>{game.turn.playsRemaining}/{PLAYS_PER_TURN}</b>
          </span>
        </div>
        <div className="top-actions">
          <button className="btn ghost small" onClick={() => setShowHistory(true)}>History</button>
          <button className="btn ghost small" onClick={() => navigate("/rules")}>Rules</button>
          <button className="btn ghost small" aria-pressed={sound} onClick={() => setSettings({ soundEnabled: !sound })} aria-label={sound ? "Mute sound" : "Unmute sound"}>{sound ? "🔊" : "🔇"}</button>
        </div>
      </header>

      <div className="table-scroll">
      <div className="opps">
        {opponents.map((p) => (
          <PlayerPanel key={p.id} player={p} game={game} isMe={false} isActive={active.id === p.id} isWaiting={dm.id === p.id && active.id !== p.id} setWidth={opponents.length > 2 ? 54 : 64} bankWidth={opponents.length > 2 ? 30 : 38} />
        ))}
      </div>

      <PlayZone>
        <div className="pile">
          <button data-pile="draw" className={`pile-draw ${canDraw ? "ready" : ""}`} disabled={!canDraw} onClick={() => dispatch({ type: "DRAW", playerId: me.id })} aria-label={`Draw pile, ${game.drawPile.length} cards. ${canDraw ? "Click to draw." : ""}`}>
            {game.drawPile[0] ? <Card card={game.drawPile[0]} faceDown width="var(--pile-w)" /> : <div className="pile-empty" style={{ width: "var(--pile-w)" }} />}
            <span className="pile-count">{game.drawPile.length}</span>
          </button>
          <div className="pile-label">Draw</div>
        </div>
        <div className="status-box">
          <div className={`status ${noPlaysLeft ? "status-done" : ""}`} role="status">{status}</div>
          <div className="center-buttons">
            {canDraw && <button className="btn primary draw-now" onClick={() => dispatch({ type: "DRAW", playerId: me.id })}><span className="spinner" aria-hidden /> Drawing {drawCount} cards… <small>(tap to skip)</small></button>}
            {canPlay && !autoEnd && <button className={`btn green ${noPlaysLeft ? "large end-pulse" : ""}`} onClick={() => (game.turn.playsRemaining > 0 ? setConfirmEnd(true) : endTurn())}>{noPlaysLeft ? "End turn ➜" : "End turn"}</button>}
          </div>
          {recap.length > 0 ? (
            <div className="recap" aria-label="Since your last turn">
              <b>Since your last turn</b>
              <ul>{recap.slice(-5).map((m, i) => <li key={i}>{m}</li>)}</ul>
            </div>
          ) : (
            <div className="last-event">{game.history.at(-1)?.message}</div>
          )}
          {pending && pending.claims[pending.claimIndex] && (
            <div className="in-play" aria-label="Action in play">
              {pending.cards.map((c) => <Card key={c.id} card={c} width={58} />)}
              <span className="in-play-text"><ClaimSentence game={game} actorId={pending.actorId} claim={pending.claims[pending.claimIndex]!} /></span>
            </div>
          )}
        </div>
        <div className="pile">
          <div className="pile-discard">
            {top ? <Card card={top} width="var(--pile-w)" /> : <div className="pile-empty" style={{ width: "var(--pile-w)" }} />}
            <span className="pile-count">{game.discardPile.length}</span>
          </div>
          <div className="pile-label">Discard</div>
        </div>
      </PlayZone>

      <div className="mine-wrap">
        <PlayerPanel player={me} game={game} isMe isActive={active.id === me.id} isWaiting={false} setWidth={64} bankWidth={44} onSetCardClick={canPlay ? (c) => setWildId(c.id) : undefined} />
      </div>
      </div>

      <footer className="hand-bar">
        <div className="hand-label">
          Your hand · {me.hand.length} card{me.hand.length === 1 ? "" : "s"}{me.hand.length > 7 ? " (over limit)" : ""}
          {myTurn && phase === "play" && <span className="hand-plays"> · {game.turn.playsRemaining} of {PLAYS_PER_TURN} plays left ({game.turn.cardsPlayed} played)</span>}
        </div>
        <div className="hand" role="list" aria-label="Your hand">
          {me.hand.length === 0 && <div className="pp-none">Your hand is empty{canDraw ? " – you'll draw 5!" : " – drawing 5 before the turn ends"}</div>}
          {me.hand.map((c) => (
            <HandCard key={c.id} card={c} selected={selectedId === c.id} canPlay={canPlay && !noPlaysLeft} fresh={freshIds.has(c.id)} onClick={() => onHandClick(c)} />
          ))}
        </div>
      </footer>

      <CardFlights game={game} boardVisible />
      {toast && <div className="toast" role="alert">{toast}</div>}
      {selected && canPlay && !noPlaysLeft && <PlayPanel game={game} me={me} card={selected} onClose={() => setSelectedId(null)} />}
      {wild && canPlay && <MoveWildModal game={game} me={me} card={wild} onClose={() => setWildId(null)} />}
      {iDecide && pending?.step === "response" && <ResponseModal game={game} me={me} />}
      {iDecide && pending?.step === "payment" && <PaymentModal key={`${pending.id}:${pending.claimIndex}`} game={game} me={me} />}
      {myTurn && phase === "discard" && <DiscardModal game={game} me={me} />}
      {showHistory && <HistoryPanel game={game} onClose={() => setShowHistory(false)} />}
      {confirmEnd && (
        <Modal label="End turn" title="End your turn?" onClose={() => setConfirmEnd(false)}
          footer={<><button className="btn green" onClick={endTurn}>End turn</button><button className="btn ghost" onClick={() => setConfirmEnd(false)}>Keep playing</button></>}>
          <p>You still have {game.turn.playsRemaining} play{game.turn.playsRemaining === 1 ? "" : "s"} left this turn.</p>
        </Modal>
      )}
    </div>
    </DndProvider>
  );
}


/** The middle of the table: drop any card here to choose how to play it. */
function PlayZone({ children }: { children: React.ReactNode }) {
  const dz = useDropZone({ kind: "play" });
  return (
    <div className={`play-zone ${dz.className}`} {...dz.props}>
      {children}
      {dz.className && <div className="dz-hint">Drop to choose how to play</div>}
    </div>
  );
}
