import { PROPERTY_GROUPS } from "../../game/cards/propertyGroups";
import type { Card as CardModel } from "../../game/types/card.types";
import type { GameState, PropertySet } from "../../game/types/game.types";
import { Card } from "../Card/Card";
import { Cash } from "../ui/Cash";
import { useDragSource, useDropZone } from "./dnd";
import { setStatus } from "./helpers";

interface Props {
  set: PropertySet;
  game: GameState;
  /** Card width in px. */
  width: number;
  onCardClick?: (card: CardModel) => void;
  isDisabled?: (card: CardModel) => boolean;
  /** Cards for which no button is rendered at all (display only). */
  isStatic?: (card: CardModel) => boolean;
  selectedIds?: ReadonlySet<string>;
  /** Show the whole set as one clickable target (Deal Breaker). */
  onSetClick?: () => void;
  setDisabled?: boolean;
  setSelected?: boolean;
  showBuildings?: boolean;
  /** Make this set a drag-and-drop target (only used on the viewer's own table). */
  droppable?: boolean;
  /** Wild cards in this set can be dragged to another set. */
  dragWilds?: boolean;
  /** House / Hotel chips can be moved (click or drag) on your turn. */
  onBuildingClick?: (card: CardModel) => void;
}

export function PropertySetView({
  set,
  game,
  width,
  onCardClick,
  isDisabled,
  isStatic,
  selectedIds,
  onSetClick,
  setDisabled,
  setSelected,
  showBuildings = true,
  droppable,
  dragWilds,
  onBuildingClick,
}: Props) {
  const dz = useDropZone(droppable ? { kind: "set", setId: set.id } : null);
  const g = PROPERTY_GROUPS[set.color];
  const st = setStatus(set, game);
  const body = (
    <>
      <div className="pset-head" style={{ ["--hex" as string]: g.hex }}>
        <span className="pset-dot" />
        <b>{g.label}</b>
        <span className="pset-count">
          {st.count}/{st.size}
        </span>
        <span className="pset-rent">
          <Cash amount={st.rent} size="sm" />
        </span>
        {st.complete && (
          <span className="pset-done" title="Complete set">
            ✓
          </span>
        )}
      </div>
      <div className="pset-stack" style={{ ["--cw" as string]: `${width}px` }}>
        {set.cards.map((c) => {
          const dis = isDisabled?.(c) ?? false;
          const sel = selectedIds?.has(c.id) ?? false;
          const inner = (
            <>
              <Card card={c} width={width} assignedColor={set.color} />
              {c.type === "property-wild" && (
                <span
                  className="pset-assigned"
                  style={{
                    background: g.hex,
                    color: ["yellow", "light-blue", "utility"].includes(set.color) ? "#222" : "#fff",
                  }}
                >
                  {g.label}
                </span>
              )}
            </>
          );
          return onCardClick && !isStatic?.(c) ? (
            <DraggableButton
              key={c.id}
              cardId={c.id}
              className={`pset-card interactive ${sel ? "sel" : ""}`}
              disabled={dis}
              onClick={() => onCardClick(c)}
              label={`${c.name}${dis ? " (unavailable)" : ""}`}
              pressed={sel}
              drag={dragWilds && c.type === "property-wild" ? { cardId: c.id, from: "table" } : null}
            >
              {inner}
            </DraggableButton>
          ) : (
            <TrackedCard key={c.id} cardId={c.id} className="pset-card">
              {inner}
            </TrackedCard>
          );
        })}
      </div>
      {showBuildings && (set.house || set.hotel) && (
        <div className="pset-build">
          {set.house && (
            <BuildingChip
              card={set.house}
              label="House +3"
              movable={!!onBuildingClick}
              onClick={onBuildingClick ? () => onBuildingClick(set.house!) : undefined}
            />
          )}
          {set.hotel && (
            <BuildingChip
              card={set.hotel}
              label="Hotel +4"
              movable={!!onBuildingClick}
              onClick={onBuildingClick ? () => onBuildingClick(set.hotel!) : undefined}
            />
          )}
        </div>
      )}
    </>
  );
  const cls = `pset ${st.complete ? "complete" : ""} ${setSelected ? "sel" : ""} ${dz.className}`;
  if (onSetClick) {
    return (
      <button
        type="button"
        className={`${cls} as-button`}
        disabled={setDisabled}
        onClick={onSetClick}
        aria-pressed={setSelected}
      >
        {body}
      </button>
    );
  }
  return (
    <div className={cls} {...dz.props}>
      {body}
    </div>
  );
}

function BuildingChip({
  card,
  label,
  movable,
  onClick,
}: {
  card: CardModel;
  label: string;
  movable: boolean;
  onClick?: () => void;
}) {
  const src = useDragSource(movable ? { cardId: card.id, from: "table" } : null);
  if (!onClick)
    return (
      <span data-board-card={card.id} title={label}>
        {label}
      </span>
    );
  return (
    <button
      type="button"
      data-board-card={card.id}
      className="pset-build-btn"
      onClick={onClick}
      aria-label={`${label}. Move it to another complete set.`}
      {...src}
    >
      {label}
    </button>
  );
}

function TrackedCard({
  cardId,
  className,
  children,
}: {
  cardId: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <div data-board-card={cardId} className={className}>
      {children}
    </div>
  );
}

function DraggableButton({
  cardId,
  className,
  disabled,
  onClick,
  label,
  pressed,
  drag,
  children,
}: {
  cardId: string;
  className: string;
  disabled: boolean;
  onClick: () => void;
  label: string;
  pressed: boolean;
  drag: { cardId: string; from: "table" } | null;
  children: React.ReactNode;
}) {
  const src = useDragSource(drag);
  return (
    <button
      type="button"
      data-board-card={cardId}
      className={className}
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      {...src}
    >
      {children}
    </button>
  );
}
