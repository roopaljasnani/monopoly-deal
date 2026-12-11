import { createContext, useContext, useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { playSound } from "../../audio/sound";
import { generateMoves } from "../../game/ai/generateMoves";
import { HOTEL_RENT_BONUS, HOUSE_RENT_BONUS, PROPERTY_GROUPS, SETS_TO_WIN } from "../../game/cards/propertyGroups";
import { payableTotal } from "../../game/engine/payments";
import { completeColors, isSetComplete } from "../../game/engine/properties";
import { applyDoubles, calculateRent } from "../../game/engine/rentCalculator";
import type { Card as CardModel, PropertyColor } from "../../game/types/card.types";
import type { Command } from "../../game/types/command.types";
import type { GameState, Player } from "../../game/types/game.types";
import { useGameStore } from "../../store/gameStore";
import { Card } from "../Card/Card";
import { Avatar } from "../ui/Avatar";
import { Cash } from "../ui/Cash";
import { Modal } from "../ui/Modal";
import { PropertySetView } from "./PropertySetView";
import { colorLabel, winsGame } from "./helpers";

/**
 * The main action of a panel lives in the footer row (left), with the secondary "Bank it instead" and
 * Cancel on the right. Panels render it through <Primary>, which portals into that slot.
 */
const PrimarySlot = createContext<HTMLElement | null>(null);
function Primary(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  const slot = useContext(PrimarySlot);
  const btn = <button type="button" {...props} />;
  return slot ? createPortal(btn, slot) : btn;
}

type M<T extends Command["type"]> = Extract<Command, { type: T }>;

interface Props {
  game: GameState;
  me: Player;
  card: CardModel;
  onClose: () => void;
}

const HINTS: Record<string, string> = {
  "just-say-no": "Keep this in hand – you play it in response when an action is played against you. You can also bank it as M4.",
  "double-rent": "Play this together with a Rent card to double the rent. You can also bank it as M1.",
};

export function PlayPanel({ game, me, card, onClose }: Props) {
  const dispatch = useGameStore((s) => s.dispatch);
  const lastError = useGameStore((s) => s.lastError);
  const moves = useMemo(() => generateMoves(game, me.id).filter((m) => "cardId" in m && m.cardId === card.id), [game, me.id, card.id]);

  const [slot, setSlot] = useState<HTMLElement | null>(null);

  const run = (cmd: Command) => {
    if (dispatch(cmd)) onClose();
    else playSound("error");
  };

  const bankMove = moves.find((m): m is M<"BANK"> => m.type === "BANK");
  // Banking is the main button only when the card has no real play. Otherwise it stays a quiet fallback.
  const canPlayThis = moves.some((m) => m.type !== "BANK");
  const noPlays = game.turn.playsRemaining <= 0;
  const opponents = game.players.filter((p) => p.id !== me.id);

  let body: ReactNode = null;
  switch (card.type) {
    case "property":
    case "property-wild":
      body = <PropertyOptions game={game} me={me} moves={moves.filter((m): m is M<"PLAY_PROPERTY"> => m.type === "PLAY_PROPERTY")} card={card} onRun={run} />;
      break;
    case "house":
    case "hotel":
      body = <BuildingOptions game={game} me={me} card={card} moves={moves.filter((m): m is M<"PLAY_BUILDING"> => m.type === "PLAY_BUILDING")} onRun={run} />;
      break;
    case "rent":
      body = <RentOptions game={game} me={me} card={card} moves={moves.filter((m): m is M<"PLAY_RENT"> => m.type === "PLAY_RENT")} opponents={opponents} onRun={run} />;
      break;
    case "action":
      body = <ActionOptions game={game} me={me} card={card} moves={moves} opponents={opponents} onRun={run} />;
      break;
    default:
      break;
  }

  return (
    <Modal
      wide
      onClose={onClose}
      label={`Play ${card.name}`}
      title={card.name}
      footer={
        <>
          <span className="pp-primary" ref={setSlot} />
          {bankMove && (
            // When the card can be played, banking is the fallback: small and grey, next to Cancel,
            // so it can't be hit by mistake instead of the real action.
            canPlayThis ? (
              <button className="btn ghost small bank-alt" onClick={() => run(bankMove)}>
                Bank it instead (M{card.value})
              </button>
            ) : (
              <button className="btn green" onClick={() => run(bankMove)}>
                Add to bank (M{card.value})
              </button>
            )
          )}
          <button className="btn ghost" onClick={onClose}>Cancel</button>
        </>
      }
    >
      <div className="play-head">
        <Card card={card} width={120} />
        <div className="play-info">
          {noPlays && <p className="warn">You have no plays left this turn.</p>}
          {card.actionType && HINTS[card.actionType] && <p>{HINTS[card.actionType]}</p>}
          {!body && !bankMove && <p>This card can't be played right now.</p>}
          {card.type === "property" || card.type === "property-wild" ? <p className="muted">Properties can't be banked.</p> : null}
          {lastError && <p className="warn" role="alert">{lastError}</p>}
        </div>
      </div>
      <PrimarySlot.Provider value={slot}>{body}</PrimarySlot.Provider>
    </Modal>
  );
}

/* ------------------------------ property ------------------------------ */

/** How far along the player's table is for a colour: "2/3", or "Complete" once a full set exists. */
function progressFor(game: GameState, me: Player, color: PropertyColor): { text: string; complete: boolean } {
  const sets = me.properties.filter((s) => s.color === color);
  const size = PROPERTY_GROUPS[color].setSize;
  if (sets.some((s) => isSetComplete(s, game.rules))) return { text: "Complete ✓", complete: true };
  const have = sets.reduce((n, s) => Math.max(n, s.cards.length), 0);
  return { text: `${have}/${size}`, complete: false };
}

function PropertyOptions({ game, me, moves, card, onRun }: { game: GameState; me: Player; moves: M<"PLAY_PROPERTY">[]; card: CardModel; onRun: (c: Command) => void }) {
  if (moves.length === 0) return null;
  if (card.type === "property") {
    return (
      <Primary className="btn blue" onClick={() => onRun(moves[0]!)}>Place on the table</Primary>
    );
  }
  if (moves.length === 1) {
    const m = moves[0]!;
    return (
      <Primary className="btn blue" onClick={() => onRun(m)}>
        <span className="swatch" style={{ background: PROPERTY_GROUPS[m.color!].hex }} /> Place as {colorLabel(m.color!)} ({progressFor(game, me, m.color!).text})
      </Primary>
    );
  }
  // A colour that this Wild would complete is the obvious play – offer it as the main action
  // (and say when it wins the game), keeping the other colours as a smaller alternative.
  const doneColors = completeColors(me, game.rules);
  const completes = (m: M<"PLAY_PROPERTY">) => {
    const p = progressFor(game, me, m.color!);
    if (p.complete) return false;
    const have = me.properties.filter((x) => x.color === m.color).reduce((n, x) => Math.max(n, x.cards.length), 0);
    return have === PROPERTY_GROUPS[m.color!].setSize - 1;
  };
  const wins = (m: M<"PLAY_PROPERTY">) => completes(m) && doneColors.size + 1 >= SETS_TO_WIN && winsGame(game, me.id, m);
  // Every colour this Wild would complete is a main action (winning ones first).
  const best = [...moves.filter(wins), ...moves.filter((m) => completes(m) && !wins(m))];
  const others = moves.filter((m) => !best.includes(m));
  const names = best.map((m) => colorLabel(m.color!));
  return (
    <div>
      {best.map((m) => (
        <Primary key={m.color} className="btn green" onClick={() => onRun(m)}>
          <span className="swatch" style={{ background: PROPERTY_GROUPS[m.color!].hex }} />
          {wins(m) ? `Complete ${colorLabel(m.color!)} – you win!` : `Complete the ${colorLabel(m.color!)} set`}
        </Primary>
      ))}
      <p className="muted">
        {best.length === 0
          ? "Choose the colour to play this Wild as (you can move it later during your turn):"
          : others.length === 0
            ? `This Wild completes your ${names.join(" and ")} ${best.length > 1 ? "sets – pick one." : "set."}`
            : `This Wild completes your ${names.join(" and ")} ${best.length > 1 ? "sets" : "set"}. Or play it as another colour:`}
      </p>
      {others.length > 0 && (
        <div className="color-grid">
          {others.map((m) => (
            <button key={m.color} className="color-btn" onClick={() => onRun(m)}>
              <span className="swatch lg" style={{ background: PROPERTY_GROUPS[m.color!].hex }} />
              {colorLabel(m.color!)}
              <span className={`color-have ${progressFor(game, me, m.color!).complete ? "done" : ""}`}>{progressFor(game, me, m.color!).text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ buildings ------------------------------ */

function BuildingOptions({ game, me, card, moves, onRun }: { game: GameState; me: Player; card: CardModel; moves: M<"PLAY_BUILDING">[]; onRun: (c: Command) => void }) {
  const bonus = card.type === "house" ? HOUSE_RENT_BONUS : HOTEL_RENT_BONUS;
  if (moves.length === 0) {
    return <p className="muted">{card.type === "house" ? "You need a complete set (not Railroad or Utility) without a House." : "You need a complete set that already has a House."}</p>;
  }
  if (moves.length === 1) {
    const m = moves[0]!;
    const set = me.properties.find((x) => x.id === m.setId)!;
    const rent = calculateRent(me, set.color, game.rules);
    return (
      <Primary className="btn blue" onClick={() => onRun(m)}>
        <span className="swatch" style={{ background: PROPERTY_GROUPS[set.color].hex }} />
        Add to {colorLabel(set.color)} set · rent M{rent} → M{rent + bonus}
      </Primary>
    );
  }
  return (
    <div className="opt-grid">
      {moves.map((m) => {
        const set = me.properties.find((s) => s.id === m.setId)!;
        const rent = calculateRent(me, set.color, game.rules);
        return (
          <button key={m.setId} className="btn blue" onClick={() => onRun(m)}>
            <span className="swatch" style={{ background: PROPERTY_GROUPS[set.color].hex }} />
            {colorLabel(set.color)} set · rent M{rent} → M{rent + bonus}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------ rent ------------------------------ */

function RentOptions({ game, me, card, moves, opponents, onRun }: { game: GameState; me: Player; card: CardModel; moves: M<"PLAY_RENT">[]; opponents: Player[]; onRun: (c: Command) => void }) {
  const colors = [...new Set(moves.map((m) => m.color))];
  const [color, setColor] = useState<PropertyColor | null>(colors.length === 1 ? colors[0]! : null);
  const [doubles, setDoubles] = useState(0);
  const [target, setTarget] = useState<string | null>(opponents.length === 1 ? opponents[0]!.id : null);
  if (colors.length === 0) return <p className="muted">You don't own any properties of the colours on this card yet.</p>;
  const forColor = moves.filter((m) => m.color === color);
  const doubleOptions = [...new Set(forColor.map((m) => m.doubleCardIds.length))].sort();
  const oneTarget = !!card.anyColor && game.rules.anyColorRentTargetsOnePlayer;
  const base = color ? calculateRent(me, color, game.rules) : 0;
  const amount = applyDoubles(base, doubles);
  const picked = forColor.find((m) => m.doubleCardIds.length === doubles && (!oneTarget || m.targetId === target));
  const affected = oneTarget ? opponents.filter((o) => o.id === target) : opponents;
  return (
    <div className="rent-flow">
      <p className="muted">Choose a colour to charge rent for:</p>
      <div className="color-grid">
        {colors.map((c) => (
          <button key={c} className={`color-btn ${color === c ? "on" : ""}`} onClick={() => { setColor(c!); setDoubles(0); }} aria-pressed={color === c}>
            <span className="swatch lg" style={{ background: PROPERTY_GROUPS[c!].hex }} />
            <span className="color-btn-name">{colorLabel(c!)}</span>
            <Cash amount={calculateRent(me, c!, game.rules)} size="sm" />
          </button>
        ))}
      </div>
      {color && doubleOptions.length > 1 && (
        <div className="seg" role="radiogroup" aria-label="Double the rent">
          {doubleOptions.map((n) => (
            <button key={n} role="radio" aria-checked={doubles === n} className={doubles === n ? "on" : ""} onClick={() => setDoubles(n)}>
              {n === 0 ? "Normal rent" : `Double the Rent ×${2 ** n} (uses ${n} card${n > 1 ? "s" : ""} & ${n} play${n > 1 ? "s" : ""})`}
            </button>
          ))}
        </div>
      )}
      {color && doubleOptions.length <= 1 && (() => {
        const held = me.hand.filter((c) => c.actionType === "double-rent").length;
        if (held === 0) return null;
        const left = game.turn.playsRemaining;
        // Rent itself takes one play and each Double the Rent takes another.
        return (
          <p className="muted" role="note">
            You hold Double the Rent, but {left < 2 ? `it needs a play of its own and you only have ${left} left this turn (the Rent uses it).` : "it can't be used with this Rent right now."}
          </p>
        );
      })()}
      {color && oneTarget && opponents.length > 1 && (
        <div className="target-row">
          {opponents.map((o) => (
            <button key={o.id} className={`target-btn ${target === o.id ? "on" : ""}`} onClick={() => setTarget(o.id)} aria-pressed={target === o.id}>
              <Avatar player={o} size={26} /> {o.name}
            </button>
          ))}
        </div>
      )}
      {color && (
        <div className="rent-bill">
          <span className="rent-bill-kicker">You charge</span>
          <Cash amount={amount} />
          {doubles > 0 && <span className="rent-bill-note">Doubled ×{2 ** doubles}</span>}
          {affected.length > 0 ? (
            <ul>{affected.map((o) => <li key={o.id}><b>{o.name}</b> pays <Cash amount={amount} size="sm" /> <span className="muted">· can pay <Cash amount={payableTotal(o)} size="sm" /></span></li>)}</ul>
          ) : (
            <p className="muted">Pick who pays.</p>
          )}
        </div>
      )}
      <Primary className="btn primary" disabled={!picked} onClick={() => picked && onRun(picked)}>Charge rent</Primary>
    </div>
  );
}

/* ------------------------------ other actions ------------------------------ */

function ActionOptions({ game, me, card, moves, opponents, onRun }: { game: GameState; me: Player; card: CardModel; moves: Command[]; opponents: Player[]; onRun: (c: Command) => void }) {
  switch (card.actionType) {
    case "pass-go": {
      const m = moves.find((x) => x.type === "PLAY_PASS_GO");
      return m ? <Primary className="btn blue" onClick={() => onRun(m)}>Play – draw 2 extra cards</Primary> : null;
    }
    case "birthday": {
      const m = moves.find((x) => x.type === "PLAY_BIRTHDAY");
      return m ? (
        <div>
          <p className="muted">Every other player pays you M2.</p>
          <Primary className="btn blue" onClick={() => onRun(m)}>Play – collect M2 from everyone</Primary>
        </div>
      ) : null;
    }
    case "debt-collector": {
      const ms = moves.filter((x): x is M<"PLAY_DEBT_COLLECTOR"> => x.type === "PLAY_DEBT_COLLECTOR");
      const only = ms.length === 1 ? opponents.find((p) => p.id === ms[0]!.targetId) : undefined;
      if (only) {
        return (
          <Primary className="btn blue" onClick={() => onRun(ms[0]!)}>
            <Avatar player={only} size={22} /> Collect M5 from {only.name}
          </Primary>
        );
      }
      return (
        <div>
          <p className="muted">Who owes you M5?</p>
          <div className="target-row">
            {ms.map((m) => {
              const o = opponents.find((p) => p.id === m.targetId)!;
              return (
                <button key={m.targetId} className="target-btn" onClick={() => onRun(m)}>
                  <Avatar player={o} size={26} /> {o.name}
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    case "sly-deal":
      return <SlyDealPicker game={game} moves={moves.filter((x): x is M<"PLAY_SLY_DEAL"> => x.type === "PLAY_SLY_DEAL")} opponents={opponents} onRun={onRun} />;
    case "forced-deal":
      return <ForcedDealPicker game={game} me={me} moves={moves.filter((x): x is M<"PLAY_FORCED_DEAL"> => x.type === "PLAY_FORCED_DEAL")} opponents={opponents} onRun={onRun} />;
    case "deal-breaker":
      return <DealBreakerPicker game={game} moves={moves.filter((x): x is M<"PLAY_DEAL_BREAKER"> => x.type === "PLAY_DEAL_BREAKER")} opponents={opponents} onRun={onRun} />;
    default:
      return null;
  }
}

function OpponentSets({ game, opponents, allowed, selected, onPick, width = 70 }: { game: GameState; opponents: Player[]; allowed: ReadonlySet<string>; selected: ReadonlySet<string>; onPick: (ownerId: string, c: CardModel) => void; width?: number }) {
  return (
    <div className="picker">
      {opponents.map((o) => (
        <div key={o.id} className="picker-col">
          <div className="picker-owner"><Avatar player={o} size={24} /> <b>{o.name}</b></div>
          {o.properties.length === 0 && <div className="pp-none">No properties</div>}
          <div className="picker-sets">
            {o.properties.map((s) => (
              <PropertySetView
                key={s.id}
                set={s}
                game={game}
                width={width}
                showBuildings={false}
                selectedIds={selected}
                isDisabled={(c) => !allowed.has(c.id)}
                onCardClick={(c) => onPick(o.id, c)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SlyDealPicker({ game, moves, opponents, onRun }: { game: GameState; moves: M<"PLAY_SLY_DEAL">[]; opponents: Player[]; onRun: (c: Command) => void }) {
  const [pick, setPick] = useState<M<"PLAY_SLY_DEAL"> | null>(moves.length === 1 ? moves[0]! : null);
  const allowed = new Set(moves.map((m) => m.targetCardId));
  if (moves.length === 0) return <p className="muted">No one has a property you can steal – properties in complete sets are protected.</p>;
  if (moves.length === 1) {
    const m = moves[0]!;
    const owner = opponents.find((o) => o.id === m.targetId);
    const c = owner?.properties.flatMap((x) => x.cards).find((x) => x.id === m.targetCardId);
    if (owner && c) {
      return (
        <div className="swap-summary">
          <Card card={c} width={64} />
          <span>Only one property can be taken: <b>{c.name}</b> from {owner.name}.</span>
          <Primary className="btn primary" onClick={() => onRun(m)}>Steal {c.name}</Primary>
        </div>
      );
    }
  }
  return (
    <div>
      <p className="muted">Choose a property to steal. Cards in complete sets are protected.</p>
      <OpponentSets game={game} opponents={opponents} allowed={allowed} selected={new Set(pick ? [pick.targetCardId] : [])} onPick={(_, c) => setPick(moves.find((m) => m.targetCardId === c.id) ?? null)} />
      <Primary className="btn primary" disabled={!pick} onClick={() => pick && onRun(pick)}>Steal it</Primary>
    </div>
  );
}

function ForcedDealPicker({ game, me, moves, opponents, onRun }: { game: GameState; me: Player; moves: M<"PLAY_FORCED_DEAL">[]; opponents: Player[]; onRun: (c: Command) => void }) {
  const [pickedGive, setGive] = useState<string | null>(null);
  const [pickedTake, setTake] = useState<string | null>(null);
  // Only one possible choice? Pick it for the player.
  const onlyGive = new Set(moves.map((m) => m.giveCardId));
  const give = pickedGive ?? (onlyGive.size === 1 ? [...onlyGive][0]! : null);
  const onlyTake = new Set(moves.filter((m) => m.giveCardId === give).map((m) => m.takeCardId));
  const take = pickedTake ?? (onlyTake.size === 1 ? [...onlyTake][0]! : null);
  if (moves.length === 0) return <p className="muted">You need a property of your own, and an opponent needs a property that isn't in a complete set.</p>;
  const mine = new Set(moves.map((m) => m.giveCardId));
  const theirs = new Set(moves.filter((m) => m.giveCardId === give).map((m) => m.takeCardId));
  const picked = moves.find((m) => m.giveCardId === give && m.takeCardId === take);
  const cardById = (id: string) => [...me.properties.flatMap((s) => s.cards), ...opponents.flatMap((o) => o.properties.flatMap((s) => s.cards))].find((c) => c.id === id);
  const g = give ? cardById(give) : undefined;
  const t = take ? cardById(take) : undefined;
  if (moves.length === 1) {
    const only = moves[0]!;
    const og = cardById(only.giveCardId);
    const ot = cardById(only.takeCardId);
    const owner = opponents.find((o) => o.id === only.targetId);
    if (og && ot) {
      return (
        <div className="swap-summary">
          <Card card={og} width={64} /> <span className="swap-arrow">⇄</span> <Card card={ot} width={64} />
          <span>Only one swap is possible: <b>{og.name}</b> for {owner ? `${owner.name}'s ` : ""}<b>{ot.name}</b>.</span>
          <Primary className="btn primary" onClick={() => onRun(only)}>Swap them</Primary>
        </div>
      );
    }
  }
  return (
    <div>
      <p className="muted"><b>1.</b> Pick one of your properties to give.</p>
      <div className="picker-sets">
        {me.properties.map((s) => (
          <PropertySetView key={s.id} set={s} game={game} width={70} showBuildings={false} selectedIds={new Set(give ? [give] : [])} isDisabled={(c) => !mine.has(c.id)} onCardClick={(c) => { setGive(c.id); setTake(null); }} />
        ))}
      </div>
      <p className="muted"><b>2.</b> {give ? "Now pick the property you want in return (complete sets are protected)." : "Then pick theirs."}</p>
      {give && <OpponentSets game={game} opponents={opponents} allowed={theirs} selected={new Set(take ? [take] : [])} onPick={(_, c) => setTake(c.id)} />}
      {g && t && (
        <div className="swap-summary">
          <Card card={g} width={64} /> <span className="swap-arrow">⇄</span> <Card card={t} width={64} />
          <span>Swap <b>{g.name}</b> for <b>{t.name}</b></span>
        </div>
      )}
      <Primary className="btn primary" disabled={!picked} onClick={() => picked && onRun(picked)}>Swap them</Primary>
    </div>
  );
}

function DealBreakerPicker({ game, moves, opponents, onRun }: { game: GameState; moves: M<"PLAY_DEAL_BREAKER">[]; opponents: Player[]; onRun: (c: Command) => void }) {
  const [pick, setPick] = useState<M<"PLAY_DEAL_BREAKER"> | null>(moves.length === 1 ? moves[0]! : null);
  if (moves.length === 0) return <p className="muted">No opponent has a complete set to steal yet.</p>;
  if (moves.length === 1) {
    const m = moves[0]!;
    const owner = opponents.find((o) => o.id === m.targetId);
    const set = owner?.properties.find((x) => x.id === m.setId);
    if (owner && set) {
      return (
        <div className="swap-summary">
          <PropertySetView set={set} game={game} width={70} />
          <span>Only one set can be taken: {owner.name}'s <b>{colorLabel(set.color)}</b> set, buildings and all.</span>
          <Primary className="btn primary" onClick={() => onRun(m)}>Take the {colorLabel(set.color)} set</Primary>
        </div>
      );
    }
  }
  return (
    <div>
      <p className="muted">Choose a complete set to take, buildings and all.</p>
      <div className="picker">
        {opponents.filter((o) => moves.some((m) => m.targetId === o.id)).map((o) => (
          <div key={o.id} className="picker-col">
            <div className="picker-owner"><Avatar player={o} size={24} /> <b>{o.name}</b></div>
            <div className="picker-sets">
              {o.properties.filter((s) => moves.some((m) => m.setId === s.id)).map((s) => (
                <PropertySetView key={s.id} set={s} game={game} width={70} onSetClick={() => setPick(moves.find((m) => m.setId === s.id) ?? null)} setSelected={pick?.setId === s.id} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <Primary className="btn primary" disabled={!pick} onClick={() => pick && onRun(pick)}>Take the set</Primary>
    </div>
  );
}
