import { isSetFull } from "../../game/engine/properties";
import type { Command } from "../../game/types/command.types";
import type { Player } from "../../game/types/game.types";
import type { Dragging, Zone } from "./dnd";

/** What dropping a dragged card on a zone should do. */
export type Drop = Command | "panel" | "move-wild" | null;

/**
 * Decides what a drag-and-drop means, given the legal moves. Pure, so it can be tested without a DOM.
 * `null` means "not a valid drop here"; "panel" opens the play panel for the card; "move-wild" opens the
 * move dialog for a Wild / building that is already on the table.
 */
export function resolveDrop(me: Player, moves: readonly Command[], canPlay: boolean, d: Dragging, z: Zone): Drop {
  if (!canPlay) return null;

  if (d.from === "hand") {
    const card = me.hand.find((c) => c.id === d.cardId);
    if (!card) return null;
    const mine = moves.filter((m) => "cardId" in m && m.cardId === card.id);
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
      const m = play.find(
        (x) =>
          x.type === "PLAY_PROPERTY" &&
          (card.type === "property" ? card.colors?.[0] === set.color : x.color === set.color),
      );
      return m && m.type === "PLAY_PROPERTY" ? { ...m, setId: set.id } : null;
    }
    return build.find((x) => x.type === "PLAY_BUILDING" && x.setId === set.id) ?? null;
  }

  // a Wild or building that is already on the table
  const moving = moves.filter(
    (m) => (m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING") && m.cardId === d.cardId,
  );
  if (z.kind === "set") {
    return (
      moving.find((m) => (m.type === "MOVE_PROPERTY" || m.type === "MOVE_BUILDING") && m.toSetId === z.setId) ?? null
    );
  }
  if (z.kind === "properties") return moving.length ? "move-wild" : null;
  return null;
}
