import type { CSSProperties, ReactNode } from "react";
import type { Card as CardModel } from "../../game/types/card.types";
import { Card } from "../Card/Card";
import { Cash } from "../ui/Cash";
import { useDropZone } from "./dnd";
import { sum } from "./helpers";

interface Props {
  cards: CardModel[];
  width: number;
  onCardClick?: (c: CardModel) => void;
  selectedIds?: ReadonlySet<string>;
  title?: string;
  droppable?: boolean;
}

/** Banked cards fanned horizontally with a running total. */
export function BankView({ cards, width, onCardClick, selectedIds, title = "Bank", droppable }: Props) {
  const dz = useDropZone(droppable ? { kind: "bank" } : null);
  const step = Math.max(14, Math.min(width * 0.46, 220 / Math.max(1, cards.length)));
  return (
    <div className={`bank ${dz.className}`} {...dz.props}>
      <div className="bank-head">
        <b>{title}</b>
        <Cash amount={sum(cards)} size="sm" />
      </div>
      {cards.length === 0 ? (
        <div className="bank-empty">empty</div>
      ) : (
        <div className="bank-fan" style={{ height: width * 1.4, width: width + step * (cards.length - 1) }}>
          {cards.map((c, i) => (
            <BankSpot
              key={c.id}
              card={c}
              style={{ left: i * step }}
              selected={!!selectedIds?.has(c.id)}
              onClick={onCardClick ? () => onCardClick(c) : undefined}
            >
              <Card card={c} width={width} />
            </BankSpot>
          ))}
        </div>
      )}
    </div>
  );
}

function BankSpot({
  card,
  style,
  selected,
  onClick,
  children,
}: {
  card: CardModel;
  style: CSSProperties;
  selected: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const className = `bank-card ${onClick ? "interactive" : ""} ${selected ? "sel" : ""}`;
  if (!onClick)
    return (
      <div data-board-card={card.id} className={className} style={style}>
        {children}
      </div>
    );
  return (
    <button
      type="button"
      data-board-card={card.id}
      className={className}
      style={style}
      onClick={onClick}
      aria-label={`${card.name}, M${card.value}`}
      aria-pressed={selected}
    >
      {children}
    </button>
  );
}
