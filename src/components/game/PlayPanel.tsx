import { useMemo, useState, type ReactNode } from "react";
import { playSound } from "../../audio/sound";
import { generateMoves } from "../../game/engine/legalMoves";
import type { Card as CardModel } from "../../game/types/card.types";
import type { Command } from "../../game/types/command.types";
import type { GameState, Player } from "../../game/types/game.types";
import { useGameStore } from "../../store/gameStore";
import { Card } from "../Card/Card";
import { Modal } from "../ui/Modal";
import { ActionOptions } from "./play/ActionOptions";
import { BuildingOptions } from "./play/BuildingOptions";
import { PrimarySlot } from "./play/Primary";
import { PropertyOptions } from "./play/PropertyOptions";
import { RentOptions } from "./play/RentOptions";
import type { M } from "./play/types";

interface Props {
  game: GameState;
  me: Player;
  card: CardModel;
  onClose: () => void;
}

const HINTS: Record<string, string> = {
  "just-say-no":
    "Keep this in hand – you play it in response when an action is played against you. You can also bank it as M4.",
  "double-rent": "Play this together with a Rent card to double the rent. You can also bank it as M1.",
};

export function PlayPanel({ game, me, card, onClose }: Props) {
  const dispatch = useGameStore((s) => s.dispatch);
  const lastError = useGameStore((s) => s.lastError);
  const moves = useMemo(
    () => generateMoves(game, me.id).filter((m) => "cardId" in m && m.cardId === card.id),
    [game, me.id, card.id],
  );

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
      body = (
        <PropertyOptions
          game={game}
          me={me}
          moves={moves.filter((m): m is M<"PLAY_PROPERTY"> => m.type === "PLAY_PROPERTY")}
          card={card}
          onRun={run}
        />
      );
      break;
    case "house":
    case "hotel":
      body = (
        <BuildingOptions
          game={game}
          me={me}
          card={card}
          moves={moves.filter((m): m is M<"PLAY_BUILDING"> => m.type === "PLAY_BUILDING")}
          onRun={run}
        />
      );
      break;
    case "rent":
      body = (
        <RentOptions
          game={game}
          me={me}
          card={card}
          moves={moves.filter((m): m is M<"PLAY_RENT"> => m.type === "PLAY_RENT")}
          opponents={opponents}
          onRun={run}
        />
      );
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
          {bankMove &&
            // When the card can be played, banking is the fallback: small and grey, next to Cancel,
            // so it can't be hit by mistake instead of the real action.
            (canPlayThis ? (
              <button className="btn ghost small bank-alt" onClick={() => run(bankMove)}>
                Bank it instead (M{card.value})
              </button>
            ) : (
              <button className="btn green" onClick={() => run(bankMove)}>
                Add to bank (M{card.value})
              </button>
            ))}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <div className="play-head">
        <Card card={card} width={120} />
        <div className="play-info">
          {noPlays && <p className="warn">You have no plays left this turn.</p>}
          {card.actionType && HINTS[card.actionType] && <p>{HINTS[card.actionType]}</p>}
          {!body && !bankMove && (
            <p>
              {card.type === "property-wild"
                ? "The Multicolour Wild can't sit on its own – it needs another property on the table first. Keep it until you have one."
                : "This card can't be played right now."}
            </p>
          )}
          {card.type === "property" || card.type === "property-wild" ? (
            <p className="muted">Properties can't be banked.</p>
          ) : null}
          {lastError && (
            <p className="warn" role="alert">
              {lastError}
            </p>
          )}
        </div>
      </div>
      <PrimarySlot.Provider value={slot}>{body}</PrimarySlot.Provider>
    </Modal>
  );
}
