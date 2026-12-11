import type { Card as CardModel } from "../../game/types/card.types";
import { Card } from "../Card/Card";
import { useDragSource } from "./dnd";

interface Props {
  card: CardModel;
  selected: boolean;
  canPlay: boolean;
  fresh?: boolean;
  onClick: () => void;
}

export function HandCard({ card, selected, canPlay, fresh, onClick }: Props) {
  const src = useDragSource(canPlay ? { cardId: card.id, from: "hand" } : null);
  return (
    <div role="listitem" className="hand-item">
      <button
        data-board-card={card.id}
        className={`hand-card ${selected ? "sel" : ""} ${!canPlay ? "dim" : ""} ${fresh ? "fresh" : ""}`}
        onClick={onClick}
        aria-label={`${card.type === "money" ? "Money" : card.name}, worth M${card.value}.${canPlay ? " Click to play, or drag onto the table." : ""}`}
        {...src}
      >
        <Card card={card} width="var(--hand-w)" />
      </button>
    </div>
  );
}
