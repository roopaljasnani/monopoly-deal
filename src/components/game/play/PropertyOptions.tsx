import { PROPERTY_GROUPS, SETS_TO_WIN } from "../../../game/cards/propertyGroups";
import { completeColors, isSetComplete } from "../../../game/engine/properties";
import { winsGame } from "../../../game/engine/quickPlay";
import type { Card as CardModel, PropertyColor } from "../../../game/types/card.types";
import type { Command } from "../../../game/types/command.types";
import type { GameState, Player } from "../../../game/types/game.types";
import { colorLabel } from "../helpers";
import { Primary } from "./Primary";
import type { M } from "./types";

/* ------------------------------ property ------------------------------ */

/** How far along the player's table is for a colour: "2/3", or "Complete" once a full set exists. */
export function progressFor(game: GameState, me: Player, color: PropertyColor): { text: string; complete: boolean } {
  const sets = me.properties.filter((s) => s.color === color);
  const size = PROPERTY_GROUPS[color].setSize;
  if (sets.some((s) => isSetComplete(s, game.rules))) return { text: "Complete ✓", complete: true };
  const have = sets.reduce((n, s) => Math.max(n, s.cards.length), 0);
  return { text: `${have}/${size}`, complete: false };
}

export function PropertyOptions({
  game,
  me,
  moves,
  card,
  onRun,
}: {
  game: GameState;
  me: Player;
  moves: M<"PLAY_PROPERTY">[];
  card: CardModel;
  onRun: (c: Command) => void;
}) {
  if (moves.length === 0) return null;
  if (card.type === "property") {
    return (
      <Primary className="btn blue" onClick={() => onRun(moves[0]!)}>
        Place on the table
      </Primary>
    );
  }
  if (moves.length === 1) {
    const m = moves[0]!;
    return (
      <Primary className="btn blue" onClick={() => onRun(m)}>
        <span className="swatch" style={{ background: PROPERTY_GROUPS[m.color!].hex }} /> Place as{" "}
        {colorLabel(m.color!)} ({progressFor(game, me, m.color!).text})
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
  const wins = (m: M<"PLAY_PROPERTY">) =>
    completes(m) && doneColors.size + 1 >= SETS_TO_WIN && winsGame(game, me.id, m);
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
              <span className={`color-have ${progressFor(game, me, m.color!).complete ? "done" : ""}`}>
                {progressFor(game, me, m.color!).text}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
