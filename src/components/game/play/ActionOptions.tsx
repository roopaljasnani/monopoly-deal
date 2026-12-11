import type { Card as CardModel } from "../../../game/types/card.types";
import type { Command } from "../../../game/types/command.types";
import type { GameState, Player } from "../../../game/types/game.types";
import { Avatar } from "../../ui/Avatar";
import { Primary } from "./Primary";
import type { M } from "./types";
import { DealBreakerPicker, ForcedDealPicker, SlyDealPicker } from "./Pickers";

/* ------------------------------ other actions ------------------------------ */

export function ActionOptions({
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
  moves: Command[];
  opponents: Player[];
  onRun: (c: Command) => void;
}) {
  switch (card.actionType) {
    case "pass-go": {
      const m = moves.find((x) => x.type === "PLAY_PASS_GO");
      return m ? (
        <Primary className="btn blue" onClick={() => onRun(m)}>
          Play – draw 2 extra cards
        </Primary>
      ) : null;
    }
    case "birthday": {
      const m = moves.find((x) => x.type === "PLAY_BIRTHDAY");
      return m ? (
        <div>
          <p className="muted">Every other player pays you M2.</p>
          <Primary className="btn blue" onClick={() => onRun(m)}>
            Play – collect M2 from everyone
          </Primary>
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
      return (
        <SlyDealPicker
          game={game}
          moves={moves.filter((x): x is M<"PLAY_SLY_DEAL"> => x.type === "PLAY_SLY_DEAL")}
          opponents={opponents}
          onRun={onRun}
        />
      );
    case "forced-deal":
      return (
        <ForcedDealPicker
          game={game}
          me={me}
          moves={moves.filter((x): x is M<"PLAY_FORCED_DEAL"> => x.type === "PLAY_FORCED_DEAL")}
          opponents={opponents}
          onRun={onRun}
        />
      );
    case "deal-breaker":
      return (
        <DealBreakerPicker
          game={game}
          moves={moves.filter((x): x is M<"PLAY_DEAL_BREAKER"> => x.type === "PLAY_DEAL_BREAKER")}
          opponents={opponents}
          onRun={onRun}
        />
      );
    default:
      return null;
  }
}
