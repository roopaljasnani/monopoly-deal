import { useState } from "react";
import type { Card as CardModel } from "../../../game/types/card.types";
import type { Command } from "../../../game/types/command.types";
import type { GameState, Player } from "../../../game/types/game.types";
import { Card } from "../../Card/Card";
import { Avatar } from "../../ui/Avatar";
import { PropertySetView } from "../PropertySetView";
import { colorLabel } from "../helpers";
import { Primary } from "./Primary";
import type { M } from "./types";

export function OpponentSets({
  game,
  opponents,
  allowed,
  selected,
  onPick,
  width = 70,
}: {
  game: GameState;
  opponents: Player[];
  allowed: ReadonlySet<string>;
  selected: ReadonlySet<string>;
  onPick: (ownerId: string, c: CardModel) => void;
  width?: number;
}) {
  return (
    <div className="picker">
      {opponents.map((o) => (
        <div key={o.id} className="picker-col">
          <div className="picker-owner">
            <Avatar player={o} size={24} /> <b>{o.name}</b>
          </div>
          {o.properties.length === 0 && <div className="pp-none">No properties</div>}
          <div className="picker-sets">
            {o.properties.map((s) => (
              <PropertySetView
                key={s.id}
                set={s}
                game={game}
                width={width}
                showBuildings={false}
                selectedIds={selected}
                isDisabled={(c) => !allowed.has(c.id)}
                onCardClick={(c) => onPick(o.id, c)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SlyDealPicker({
  game,
  moves,
  opponents,
  onRun,
}: {
  game: GameState;
  moves: M<"PLAY_SLY_DEAL">[];
  opponents: Player[];
  onRun: (c: Command) => void;
}) {
  const [pick, setPick] = useState<M<"PLAY_SLY_DEAL"> | null>(moves.length === 1 ? moves[0]! : null);
  const allowed = new Set(moves.map((m) => m.targetCardId));
  if (moves.length === 0)
    return <p className="muted">No one has a property you can steal – properties in complete sets are protected.</p>;
  if (moves.length === 1) {
    const m = moves[0]!;
    const owner = opponents.find((o) => o.id === m.targetId);
    const c = owner?.properties.flatMap((x) => x.cards).find((x) => x.id === m.targetCardId);
    if (owner && c) {
      return (
        <div className="swap-summary">
          <Card card={c} width={64} />
          <span>
            Only one property can be taken: <b>{c.name}</b> from {owner.name}.
          </span>
          <Primary className="btn primary" onClick={() => onRun(m)}>
            Steal {c.name}
          </Primary>
        </div>
      );
    }
  }
  return (
    <div>
      <p className="muted">Choose a property to steal. Cards in complete sets are protected.</p>
      <OpponentSets
        game={game}
        opponents={opponents}
        allowed={allowed}
        selected={new Set(pick ? [pick.targetCardId] : [])}
        onPick={(_, c) => setPick(moves.find((m) => m.targetCardId === c.id) ?? null)}
      />
      <Primary className="btn primary" disabled={!pick} onClick={() => pick && onRun(pick)}>
        Steal it
      </Primary>
    </div>
  );
}

export function ForcedDealPicker({
  game,
  me,
  moves,
  opponents,
  onRun,
}: {
  game: GameState;
  me: Player;
  moves: M<"PLAY_FORCED_DEAL">[];
  opponents: Player[];
  onRun: (c: Command) => void;
}) {
  const [pickedGive, setGive] = useState<string | null>(null);
  const [pickedTake, setTake] = useState<string | null>(null);
  // Only one possible choice? Pick it for the player.
  const onlyGive = new Set(moves.map((m) => m.giveCardId));
  const give = pickedGive ?? (onlyGive.size === 1 ? [...onlyGive][0]! : null);
  const onlyTake = new Set(moves.filter((m) => m.giveCardId === give).map((m) => m.takeCardId));
  const take = pickedTake ?? (onlyTake.size === 1 ? [...onlyTake][0]! : null);
  if (moves.length === 0)
    return (
      <p className="muted">
        You need a property of your own, and an opponent needs a property that isn't in a complete set.
      </p>
    );
  const mine = new Set(moves.map((m) => m.giveCardId));
  const theirs = new Set(moves.filter((m) => m.giveCardId === give).map((m) => m.takeCardId));
  const picked = moves.find((m) => m.giveCardId === give && m.takeCardId === take);
  const cardById = (id: string) =>
    [...me.properties.flatMap((s) => s.cards), ...opponents.flatMap((o) => o.properties.flatMap((s) => s.cards))].find(
      (c) => c.id === id,
    );
  const g = give ? cardById(give) : undefined;
  const t = take ? cardById(take) : undefined;
  if (moves.length === 1) {
    const only = moves[0]!;
    const og = cardById(only.giveCardId);
    const ot = cardById(only.takeCardId);
    const owner = opponents.find((o) => o.id === only.targetId);
    if (og && ot) {
      return (
        <div className="swap-summary">
          <Card card={og} width={64} /> <span className="swap-arrow">⇄</span> <Card card={ot} width={64} />
          <span>
            Only one swap is possible: <b>{og.name}</b> for {owner ? `${owner.name}'s ` : ""}
            <b>{ot.name}</b>.
          </span>
          <Primary className="btn primary" onClick={() => onRun(only)}>
            Swap them
          </Primary>
        </div>
      );
    }
  }
  return (
    <div>
      <p className="muted">
        <b>1.</b> Pick one of your properties to give.
      </p>
      <div className="picker-sets">
        {me.properties.map((s) => (
          <PropertySetView
            key={s.id}
            set={s}
            game={game}
            width={70}
            showBuildings={false}
            selectedIds={new Set(give ? [give] : [])}
            isDisabled={(c) => !mine.has(c.id)}
            onCardClick={(c) => {
              setGive(c.id);
              setTake(null);
            }}
          />
        ))}
      </div>
      <p className="muted">
        <b>2.</b>{" "}
        {give ? "Now pick the property you want in return (complete sets are protected)." : "Then pick theirs."}
      </p>
      {give && (
        <OpponentSets
          game={game}
          opponents={opponents}
          allowed={theirs}
          selected={new Set(take ? [take] : [])}
          onPick={(_, c) => setTake(c.id)}
        />
      )}
      {g && t && (
        <div className="swap-summary">
          <Card card={g} width={64} /> <span className="swap-arrow">⇄</span> <Card card={t} width={64} />
          <span>
            Swap <b>{g.name}</b> for <b>{t.name}</b>
          </span>
        </div>
      )}
      <Primary className="btn primary" disabled={!picked} onClick={() => picked && onRun(picked)}>
        Swap them
      </Primary>
    </div>
  );
}

export function DealBreakerPicker({
  game,
  moves,
  opponents,
  onRun,
}: {
  game: GameState;
  moves: M<"PLAY_DEAL_BREAKER">[];
  opponents: Player[];
  onRun: (c: Command) => void;
}) {
  const [pick, setPick] = useState<M<"PLAY_DEAL_BREAKER"> | null>(moves.length === 1 ? moves[0]! : null);
  if (moves.length === 0) return <p className="muted">No opponent has a complete set to steal yet.</p>;
  if (moves.length === 1) {
    const m = moves[0]!;
    const owner = opponents.find((o) => o.id === m.targetId);
    const set = owner?.properties.find((x) => x.id === m.setId);
    if (owner && set) {
      return (
        <div className="swap-summary">
          <PropertySetView set={set} game={game} width={70} />
          <span>
            Only one set can be taken: {owner.name}'s <b>{colorLabel(set.color)}</b> set, buildings and all.
          </span>
          <Primary className="btn primary" onClick={() => onRun(m)}>
            Take the {colorLabel(set.color)} set
          </Primary>
        </div>
      );
    }
  }
  return (
    <div>
      <p className="muted">Choose a complete set to take, buildings and all.</p>
      <div className="picker">
        {opponents
          .filter((o) => moves.some((m) => m.targetId === o.id))
          .map((o) => (
            <div key={o.id} className="picker-col">
              <div className="picker-owner">
                <Avatar player={o} size={24} /> <b>{o.name}</b>
              </div>
              <div className="picker-sets">
                {o.properties
                  .filter((s) => moves.some((m) => m.setId === s.id))
                  .map((s) => (
                    <PropertySetView
                      key={s.id}
                      set={s}
                      game={game}
                      width={70}
                      onSetClick={() => setPick(moves.find((m) => m.setId === s.id) ?? null)}
                      setSelected={pick?.setId === s.id}
                    />
                  ))}
              </div>
            </div>
          ))}
      </div>
      <Primary className="btn primary" disabled={!pick} onClick={() => pick && onRun(pick)}>
        Take the set
      </Primary>
    </div>
  );
}
