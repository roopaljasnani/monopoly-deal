import { completeSetCount } from "../../game/engine/selectors";
import type { Card as CardModel } from "../../game/types/card.types";
import type { GameState, Player } from "../../game/types/game.types";
import { Avatar } from "../ui/Avatar";
import { Cash } from "../ui/Cash";
import { Card } from "../Card/Card";
import { BankView } from "./BankView";
import { PropertySetView } from "./PropertySetView";
import { useDropZone } from "./dnd";
import { sum } from "./helpers";

interface Props {
  player: Player;
  game: GameState;
  isMe: boolean;
  isActive: boolean;
  isWaiting: boolean;
  setWidth: number;
  bankWidth: number;
  onSetCardClick?: (card: CardModel) => void;
}

export function PlayerPanel({ player, game, isMe, isActive, isWaiting, setWidth, bankWidth, onSetCardClick }: Props) {
  const done = completeSetCount(player, game);
  const dz = useDropZone(isMe ? { kind: "properties" } : null);
  return (
    <section
      data-player={player.id}
      className={`pp ${isMe ? "me" : ""} ${isActive ? "active" : ""} ${isWaiting ? "waiting" : ""}`}
      aria-label={`${player.name}'s area`}
    >
      <header className="pp-head">
        <Avatar player={player} size={isMe ? 34 : 28} />
        <div className="pp-name">
          <b>
            {player.name}
            {isMe && game.mode !== "pass-and-play" && player.name.trim().toLowerCase() !== "you" ? " (you)" : ""}
          </b>
          <span className="pp-sub">
            {player.type === "ai" ? `Computer · ${player.difficulty}` : "Human"} · Bank{" "}
            <Cash amount={sum(player.bank)} size="sm" />
          </span>
        </div>
        <div className="pp-meta">
          <span className={`sets-badge ${done >= 2 ? "hot" : ""}`} title="Complete sets">
            {done}/3 sets
          </span>
          {!isMe && (
            <span className="hand-count" data-hand-origin title="Cards in hand">
              <Card
                card={player.hand[0] ?? { id: "x", definitionId: "hidden", type: "hidden", name: "Hidden", value: 0 }}
                faceDown
                width={26}
                className="mini-back"
              />
              <b>{player.hand.length}</b>
            </span>
          )}
          {isActive && <span className="turn-flag">TURN</span>}
        </div>
      </header>
      <div className="pp-body">
        <BankView cards={player.bank} width={bankWidth} droppable={isMe} />
        <div className={`pp-sets ${dz.className}`} {...dz.props}>
          {player.properties.length === 0 && <div className="pp-none">No properties yet</div>}
          {player.properties.map((s) => (
            <PropertySetView
              key={s.id}
              set={s}
              game={game}
              width={setWidth}
              droppable={isMe}
              dragWilds={isMe}
              {...(isMe && onSetCardClick
                ? {
                    onCardClick: onSetCardClick,
                    onBuildingClick: onSetCardClick,
                    isStatic: (c: CardModel) => c.type !== "property-wild",
                  }
                : {})}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
