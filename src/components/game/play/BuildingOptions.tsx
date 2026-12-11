import { HOTEL_RENT_BONUS, HOUSE_RENT_BONUS, PROPERTY_GROUPS } from "../../../game/cards/propertyGroups";
import { calculateRent } from "../../../game/engine/rentCalculator";
import type { Card as CardModel } from "../../../game/types/card.types";
import type { Command } from "../../../game/types/command.types";
import type { GameState, Player } from "../../../game/types/game.types";
import { colorLabel } from "../helpers";
import { Primary } from "./Primary";
import type { M } from "./types";

/* ------------------------------ buildings ------------------------------ */

export function BuildingOptions({
  game,
  me,
  card,
  moves,
  onRun,
}: {
  game: GameState;
  me: Player;
  card: CardModel;
  moves: M<"PLAY_BUILDING">[];
  onRun: (c: Command) => void;
}) {
  const bonus = card.type === "house" ? HOUSE_RENT_BONUS : HOTEL_RENT_BONUS;
  if (moves.length === 0) {
    return (
      <p className="muted">
        {card.type === "house"
          ? "You need a complete set (not Railroad or Utility) without a House."
          : "You need a complete set that already has a House."}
      </p>
    );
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
