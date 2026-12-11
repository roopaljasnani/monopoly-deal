import { useState } from "react";
import { PROPERTY_GROUPS } from "../../../game/cards/propertyGroups";
import { payableTotal } from "../../../game/engine/payments";
import { applyDoubles, calculateRent } from "../../../game/engine/rentCalculator";
import type { Card as CardModel, PropertyColor } from "../../../game/types/card.types";
import type { Command } from "../../../game/types/command.types";
import type { GameState, Player } from "../../../game/types/game.types";
import { Avatar } from "../../ui/Avatar";
import { Cash } from "../../ui/Cash";
import { colorLabel } from "../helpers";
import { Primary } from "./Primary";
import type { M } from "./types";

/* ------------------------------ rent ------------------------------ */

export function RentOptions({
  game,
  me,
  card,
  moves,
  opponents,
  onRun,
}: {
  game: GameState;
  me: Player;
  card: CardModel;
  moves: M<"PLAY_RENT">[];
  opponents: Player[];
  onRun: (c: Command) => void;
}) {
  const colors = [...new Set(moves.map((m) => m.color))];
  const [color, setColor] = useState<PropertyColor | null>(colors.length === 1 ? colors[0]! : null);
  const [doubles, setDoubles] = useState(0);
  const [target, setTarget] = useState<string | null>(opponents.length === 1 ? opponents[0]!.id : null);
  if (colors.length === 0)
    return <p className="muted">You don't own any properties of the colours on this card yet.</p>;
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
          <button
            key={c}
            className={`color-btn ${color === c ? "on" : ""}`}
            onClick={() => {
              setColor(c!);
              setDoubles(0);
            }}
            aria-pressed={color === c}
          >
            <span className="swatch lg" style={{ background: PROPERTY_GROUPS[c!].hex }} />
            <span className="color-btn-name">{colorLabel(c!)}</span>
            <Cash amount={calculateRent(me, c!, game.rules)} size="sm" />
          </button>
        ))}
      </div>
      {color && doubleOptions.length > 1 && (
        <div className="seg" role="radiogroup" aria-label="Double the rent">
          {doubleOptions.map((n) => (
            <button
              key={n}
              role="radio"
              aria-checked={doubles === n}
              className={doubles === n ? "on" : ""}
              onClick={() => setDoubles(n)}
            >
              {n === 0
                ? "Normal rent"
                : `Double the Rent ×${2 ** n} (uses ${n} card${n > 1 ? "s" : ""} & ${n} play${n > 1 ? "s" : ""})`}
            </button>
          ))}
        </div>
      )}
      {color &&
        doubleOptions.length <= 1 &&
        (() => {
          const held = me.hand.filter((c) => c.actionType === "double-rent").length;
          if (held === 0) return null;
          const left = game.turn.playsRemaining;
          // Rent itself takes one play and each Double the Rent takes another.
          return (
            <p className="muted" role="note">
              You hold Double the Rent, but{" "}
              {left < 2
                ? `it needs a play of its own and you only have ${left} left this turn (the Rent uses it).`
                : "it can't be used with this Rent right now."}
            </p>
          );
        })()}
      {color && oneTarget && opponents.length > 1 && (
        <div className="target-row">
          {opponents.map((o) => (
            <button
              key={o.id}
              className={`target-btn ${target === o.id ? "on" : ""}`}
              onClick={() => setTarget(o.id)}
              aria-pressed={target === o.id}
            >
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
            <ul>
              {affected.map((o) => (
                <li key={o.id}>
                  <b>{o.name}</b> pays <Cash amount={amount} size="sm" />{" "}
                  <span className="muted">
                    · can pay <Cash amount={payableTotal(o)} size="sm" />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Pick who pays.</p>
          )}
        </div>
      )}
      <Primary className="btn primary" disabled={!picked} onClick={() => picked && onRun(picked)}>
        Charge rent
      </Primary>
    </div>
  );
}
