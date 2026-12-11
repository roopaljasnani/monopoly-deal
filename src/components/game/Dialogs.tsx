import { useEffect, useMemo, useState } from "react";
import { playSound } from "../../audio/sound";
import { choosePayment } from "../../game/ai/choosePayment";
import { generateMoves } from "../../game/engine/legalMoves";
import { PROPERTY_GROUPS } from "../../game/cards/propertyGroups";
import { excessCards, payableCards } from "../../game/engine/payments";
import type { Card as CardModel } from "../../game/types/card.types";
import type { Claim, GameState, Player } from "../../game/types/game.types";
import { useGameStore } from "../../store/gameStore";
import { Card } from "../Card/Card";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";
import { Cash } from "../ui/Cash";
import { colorLabel, describeClaim, playerById, sum } from "./helpers";

/** The sentence shown when a rent (or other debt) is being charged, with the amount as a money mark. */
export function ClaimSentence({ game, actorId, claim }: { game: GameState; actorId: string; claim: Claim }) {
  if (claim.kind !== "payment") return <>{describeClaim(game, actorId, claim)}</>;
  const actor = playerById(game, actorId);
  const target = playerById(game, claim.targetId);
  return (
    <>
      {target.name} owes {actor.name} <Cash amount={claim.amount} /> <span className="muted">({claim.reason})</span>
    </>
  );
}

/* ------------------------------ Just Say No response ------------------------------ */

/** How long the "you are about to lose this" warning stays up when there is nothing to decide. */
const WARNING_MS = 2600;

/** The cards that would leave the responder's table (for Forced Deal, also the ones coming in return). */
function cardsAtRisk(game: GameState, claim: Claim): CardModel[] {
  if (claim.kind === "payment") return [];
  const target = playerById(game, claim.targetId);
  const find = (p: Player, id: string) => p.properties.flatMap((s) => s.cards).find((c) => c.id === id);
  switch (claim.kind) {
    case "sly-deal": {
      const c = find(target, claim.cardId);
      return c ? [c] : [];
    }
    case "forced-deal": {
      const c = find(target, claim.takeCardId);
      return c ? [c] : [];
    }
    case "deal-breaker": {
      const set = target.properties.find((x) => x.id === claim.setId);
      if (!set) return [];
      return [...set.cards, ...(set.house ? [set.house] : []), ...(set.hotel ? [set.hotel] : [])];
    }
  }
}

export function ResponseModal({ game, me }: { game: GameState; me: Player }) {
  const dispatch = useGameStore((s) => s.dispatch);
  const pending = game.pending!;
  const claim = pending.claims[pending.claimIndex]!;
  const actor = playerById(game, pending.actorId);
  const jsn = me.hand.filter((c) => c.actionType === "just-say-no");
  const lastJsn = pending.chain[pending.chain.length - 1];
  const countering = !!lastJsn;
  const said = lastJsn ? playerById(game, lastJsn.playerId) : null;
  const atRisk = !countering ? cardsAtRisk(game, claim) : [];
  const unprotected = !countering && jsn.length === 0 && claim.kind !== "payment";
  // A "No" can't be answered unless the counter rule is on and we hold a Just Say No: just show it.
  const finalNo = countering && !(game.rules.justSayNoCanBeCountered && jsn.length > 0);
  // Nothing to decide: show the warning for a moment, then let it happen.
  // Pass & Play is one shared screen, so that screen looks and behaves the same with or without a
  // Just Say No (no countdown, same wording, always a click). On your own device the warning continues itself.
  const sharedScreen = game.mode === "pass-and-play";
  const autoAdvance = !sharedScreen && (unprotected || finalNo);
  const claimKey = `${pending.id}:${pending.claimIndex}:${pending.chain.length}`;
  useEffect(() => {
    if (!autoAdvance) return;
    const t = window.setTimeout(() => {
      if (dispatch({ type: "DECLINE_RESPONSE", playerId: me.id })) playSound("click");
    }, WARNING_MS);
    return () => window.clearTimeout(t);
  }, [autoAdvance, claimKey, me.id, dispatch]);
  return (
    <Modal
      label="Respond"
      title={countering ? `${said!.name} said NO!` : `${actor.name} plays ${pending.label}`}
      footerClassName="inline"
      footer={
        <>
          {jsn.length > 0 && !finalNo && (
            <button
              className="btn red"
              onClick={() => {
                dispatch({ type: "RESPOND_JUST_SAY_NO", playerId: me.id, cardId: jsn[0]!.id });
              }}
            >
              Just Say No!
            </button>
          )}
          <button
            className="btn ghost"
            onClick={() => {
              if (dispatch({ type: "DECLINE_RESPONSE", playerId: me.id })) playSound("click");
            }}
          >
            {sharedScreen
              ? countering
                ? "Accept their No"
                : "Allow it"
              : finalNo
                ? "Continue"
                : countering
                  ? "Accept their No"
                  : unprotected
                    ? "Continue"
                    : "Allow it"}
          </button>
        </>
      }
    >
      <div className="resp">
        <PlayedCards cards={pending.cards} who={actor.name} />
        {pending.chain.length > 0 && (
          <div className="resp-cards">
            {pending.chain.map((j) => {
              const c = [...game.discardPile, ...game.players.flatMap((p) => p.hand)].find((x) => x.id === j.cardId);
              return c ? <Card key={c.id} card={c} width={96} /> : null;
            })}
          </div>
        )}
        {atRisk.length > 0 && (
          <div className="resp-cards at-risk" aria-label="Cards at risk">
            {atRisk.map((c) => (
              <Card key={c.id} card={c} width={84} />
            ))}
          </div>
        )}
        <p className="resp-text">
          <ClaimSentence game={game} actorId={pending.actorId} claim={claim} />.
        </p>
        {autoAdvance && (
          <>
            <p className="resp-warn" role="alert">
              {finalNo
                ? `⚠ ${said!.name} said NO! Your ${pending.label} is cancelled.`
                : `⚠ You have no Just Say No – ${atRisk.length > 1 ? "these cards" : "this card"} will move to ${actor.name}.`}
            </p>
            <div
              className="resp-timer"
              key={claimKey}
              style={{ animationDuration: `${WARNING_MS}ms` }}
              aria-hidden="true"
            />
          </>
        )}
        {(sharedScreen || !finalNo) &&
          (countering ? (
            <p className="muted">Play your own Just Say No to cancel their "No", or accept it.</p>
          ) : (
            <p className="muted">
              {sharedScreen || jsn.length ? "Play Just Say No to cancel it, or let it happen." : ""}
            </p>
          ))}
      </div>
    </Modal>
  );
}

/** The action card (and Double the Rent, if it was played with it) that this prompt is about. */
function PlayedCards({ cards, who }: { cards: CardModel[]; who: string }) {
  if (cards.length === 0) return null;
  return (
    <div className="played" aria-label={`${who} played`}>
      {cards.map((c) => (
        <figure key={c.id} className="played-card">
          <Card card={c} width={92} />
          <figcaption>{c.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/* ------------------------------ payment ------------------------------ */

export function PaymentModal({ game, me }: { game: GameState; me: Player }) {
  const dispatch = useGameStore((s) => s.dispatch);
  const lastError = useGameStore((s) => s.lastError);
  const pending = game.pending!;
  const claim = pending.claims[pending.claimIndex]!;
  const amount = claim.kind === "payment" ? claim.amount : 0;
  const owner = playerById(game, pending.actorId);
  // Start from the cheapest sensible payment so the common case is a single click on "Pay".
  // Drop any card the suggestion doesn't need, so Pay is enabled on open (no change is given, but
  // paying extra on purpose is a separate choice).
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(trimToDebt(payableCards(me), choosePayment(game, me.id, amount, "hard", Math.random), amount)),
  );
  const [note, setNote] = useState<string | null>(null);
  const all = payableCards(me);
  const total = sum(all.filter((c) => picked.has(c.id)));
  const everything = picked.size === all.length;
  const enough = total >= amount || everything;
  // Paying more than necessary is never useful: if some chosen card could be dropped and the debt
  // would still be covered, say so and hold the payment back until the selection is trimmed.
  const droppable = excessCards(me, picked, amount);
  const overpaying = droppable.length > 0;
  const ok = enough && !overpaying;
  const toggle = (id: string) => {
    const next = new Set(picked);
    const set = me.properties.find((s) => s.house?.id === id || s.hotel?.id === id);
    if (next.has(id)) {
      next.delete(id);
      // The Hotel sits on the House, so it has to leave first.
      if (set?.hotel?.id === id && set.house) next.delete(set.house.id);
      setNote(null);
    } else if (set?.house?.id === id && set.hotel && !next.has(set.hotel.id)) {
      setNote("Select the Hotel first. It has to be paid before the House under it.");
    } else {
      next.add(id);
      setNote(null);
    }
    setPicked(next);
  };
  const sets = me.properties;
  const pick = (c: CardModel) => (
    <button
      key={c.id}
      type="button"
      className={`pay-card ${picked.has(c.id) ? "sel" : ""}`}
      onClick={() => toggle(c.id)}
      aria-pressed={picked.has(c.id)}
      aria-label={`${c.name}, M${c.value}`}
    >
      <Card card={c} width={78} />
      <span className="pay-val">M{c.value}</span>
    </button>
  );
  return (
    <Modal
      wide
      label="Pay"
      title={
        <>
          Pay {owner.name} <Cash amount={amount} />
        </>
      }
      footer={
        <>
          <button className="btn ghost" onClick={() => setPicked(new Set(all.map((c) => c.id)))}>
            Select all
          </button>
          <button
            className="btn primary"
            disabled={!ok}
            onClick={() => {
              dispatch({ type: "PAY", playerId: me.id, cardIds: [...picked] });
            }}
          >
            Pay <Cash amount={total} size="sm" />
          </button>
        </>
      }
    >
      <PlayedCards cards={pending.cards} who={owner.name} />
      <p className="played-line">
        Paying <b>{owner.name}</b> for <b>{claim.kind === "payment" ? claim.reason : pending.label}</b>.
      </p>
      <p className="muted">
        Choose cards from your bank and properties – no change is given. <b>A suggestion is already selected.</b>
      </p>
      <div className={`pay-status ${ok ? "ok" : ""} ${overpaying ? "over" : ""}`} role="status">
        Selected <Cash amount={total} size="sm" /> of <Cash amount={amount} size="sm" /> owed{" "}
        {overpaying ? (
          "· more than needed"
        ) : ok ? (
          total > amount ? (
            <>
              ✓ enough (<Cash amount={total - amount} size="sm" /> over – no change is given)
            </>
          ) : (
            "✓ enough"
          )
        ) : (
          <>
            · need <Cash amount={amount - total} size="sm" /> more
          </>
        )}
        {!enough && sum(all) < amount && " (you'll hand over everything you have)"}
      </div>
      {note && (
        <p className="resp-warn" role="alert">
          {note}
        </p>
      )}
      {overpaying && (
        <p className="resp-warn" role="alert">
          ⚠ You're paying more than you owe. Deselect{" "}
          {droppable
            .map((c) => c.name)
            .slice(0, 2)
            .join(" or ")}{" "}
          – the rest already covers <Cash amount={amount} size="sm" />.
        </p>
      )}
      <h3 className="pay-h">Bank</h3>
      <div className="pay-row">
        {me.bank.length ? me.bank.map(pick) : <span className="muted">Nothing banked</span>}
      </div>
      {sets.length > 0 && <h3 className="pay-h">Properties</h3>}
      <div className="pay-row">
        {sets.map((s) => (
          <div key={s.id} className="pay-set">
            <div className="pay-set-label">{colorLabel(s.color)}</div>
            <div className="pay-row">
              {s.cards.map(pick)}
              {s.house && pick(s.house)}
              {s.hotel && pick(s.hotel)}
            </div>
          </div>
        ))}
      </div>
      {lastError && (
        <p className="warn" role="alert">
          {lastError}
        </p>
      )}
    </Modal>
  );
}

/* ------------------------------ discard ------------------------------ */

export function DiscardModal({ game, me }: { game: GameState; me: Player }) {
  const dispatch = useGameStore((s) => s.dispatch);
  const excess = me.hand.length - 7;
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else if (next.size < excess) next.add(id);
    setPicked(next);
  };
  void game;
  return (
    <Modal
      wide
      label="Discard"
      title={`Discard ${excess} card${excess === 1 ? "" : "s"}`}
      footer={
        <button
          className="btn primary"
          disabled={picked.size !== excess}
          onClick={() => {
            if (dispatch({ type: "DISCARD", playerId: me.id, cardIds: [...picked] })) playSound("click");
          }}
        >
          Discard {picked.size}/{excess}
        </button>
      }
    >
      <p className="muted">You can only keep 7 cards in your hand.</p>
      <div className="pay-row">
        {me.hand.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`pay-card ${picked.has(c.id) ? "sel" : ""}`}
            onClick={() => toggle(c.id)}
            aria-pressed={picked.has(c.id)}
            aria-label={c.name}
          >
            <Card card={c} width={92} />
          </button>
        ))}
      </div>
    </Modal>
  );
}

/* ------------------------------ move a wild card ------------------------------ */

export function MoveWildModal({
  game,
  me,
  card,
  onClose,
}: {
  game: GameState;
  me: Player;
  card: CardModel;
  onClose: () => void;
}) {
  const dispatch = useGameStore((s) => s.dispatch);
  const building = card.type === "house" || card.type === "hotel";
  const moves = useMemo(
    () =>
      generateMoves(game, me.id).filter(
        (m) => (m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING") && m.cardId === card.id,
      ),
    [game, me.id, card.id],
  );
  const sets = me.properties;
  return (
    <Modal
      label={building ? "Move building" : "Move wild"}
      title={`Move ${card.name}`}
      onClose={onClose}
      footer={
        <button className="btn ghost" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="play-head">
        <Card card={card} width={96} />
        <p className="muted">
          {building
            ? "Its set has been broken up, so this House or Hotel can move. It has to land on another complete set."
            : "Moving a Wild is free. Where should it go?"}
        </p>
      </div>
      {moves.length === 0 ? (
        <p className="muted" role="note">
          {building
            ? "There's no other complete set it can go on right now."
            : card.anyColor
              ? "The Multicolour Wild can't sit on its own, and you have no other set to put it on yet. Play a property first."
              : "There's nowhere it can go right now."}
        </p>
      ) : (
        <div className="color-grid">
          {moves.map((m, i) => {
            if (m.type !== "MOVE_PROPERTY" && m.type !== "MOVE_BUILDING") return null;
            const target = m.toSetId ? sets.find((s) => s.id === m.toSetId) : undefined;
            const color = target?.color ?? (m.type === "MOVE_PROPERTY" ? m.color! : undefined);
            if (!color) return null;
            return (
              <button
                key={i}
                className="color-btn"
                onClick={() => {
                  if (dispatch(m)) onClose();
                }}
              >
                <span className="swatch lg" style={{ background: PROPERTY_GROUPS[color].hex }} />
                {colorLabel(color)}{" "}
                {target ? `(${target.cards.length}/${PROPERTY_GROUPS[color].setSize})` : "(new set)"}
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

/** Removes cards that aren't needed to cover `amount`, so a suggestion is payable in one click. */
function trimToDebt(cards: CardModel[], ids: string[], amount: number): string[] {
  const picked = new Set(ids);
  const value = (id: string) => cards.find((c) => c.id === id)?.value ?? 0;
  let total = [...picked].reduce((t, id) => t + value(id), 0);
  let changed = true;
  while (changed && total > amount) {
    changed = false;
    for (const id of picked) {
      if (total - value(id) >= amount) {
        picked.delete(id);
        total -= value(id);
        changed = true;
        break;
      }
    }
  }
  return [...picked];
}

/* ------------------------------ privacy ------------------------------ */

export function PrivacyScreen({ player, onReady, reason }: { player: Player; onReady: () => void; reason?: string }) {
  return (
    <main className="screen felt privacy" aria-live="polite">
      <div className="screen-inner narrow center-col">
        <Avatar player={player} size={84} />
        <h1>Pass the device to {player.name}</h1>
        <p className="muted">Make sure nobody else can see the screen.</p>
        {reason && <p className="reason">{reason}</p>}
        <button className="btn primary large" onClick={onReady} autoFocus>
          I'm Ready
        </button>
      </div>
    </main>
  );
}

/* ------------------------------ history ------------------------------ */

export function HistoryPanel({ game, onClose }: { game: GameState; onClose: () => void }) {
  const items = [...game.history].reverse();
  return (
    <Modal
      label="Game history"
      title="Game history"
      onClose={onClose}
      footer={
        <button className="btn ghost" onClick={onClose}>
          Close
        </button>
      }
    >
      <ol className="history">
        {items.map((e) => (
          <li key={e.seq} className={`ev ${e.kind}`}>
            <span className="ev-turn">T{e.turnNumber}</span> {e.message}
          </li>
        ))}
      </ol>
    </Modal>
  );
}
