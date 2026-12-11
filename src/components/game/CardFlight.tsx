import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Card } from "../Card/Card";
import type { Card as CardModel, PropertyColor } from "../../game/types/card.types";
import type { GameState } from "../../game/types/game.types";

interface Spot {
  rect: DOMRect;
  /** Player id, when the card sits in someone's area. Hand cards use the viewer. */
  playerId: string | null;
  inHand: boolean;
  /** Top-left of the hand or player area, so a scroll of the whole table is not a move. */
  anchorLeft: number;
  anchorTop: number;
}

interface Flight {
  id: string;
  card: CardModel;
  color?: PropertyColor;
  from: DOMRect;
  to: DOMRect;
  delay: number;
}

const MOVE = 56;
const FLIGHT_MS = 480;
const STAGGER_MS = 70;

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function measure(): Map<string, Spot> {
  const map = new Map<string, Spot>();
  const nodes = document.querySelectorAll<HTMLElement>(".pp [data-board-card], .hand [data-board-card]");
  nodes.forEach((el) => {
    const id = el.dataset.boardCard;
    if (!id || map.has(id)) return;
    const playerId = el.closest<HTMLElement>("[data-player]")?.dataset.player ?? null;
    const inHand = !!el.closest(".hand");
    const anchor = el.closest<HTMLElement>(inHand ? ".hand" : "[data-player]")?.getBoundingClientRect();
    map.set(id, {
      rect: el.getBoundingClientRect(),
      playerId,
      inHand,
      anchorLeft: anchor?.left ?? 0,
      anchorTop: anchor?.top ?? 0,
    });
  });
  return map;
}

function rectOf(selector: string): DOMRect | null {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width < 2 ? null : r;
}

function far(a: DOMRect, b: DOMRect): boolean {
  return Math.hypot(a.left - b.left, a.top - b.top) >= MOVE;
}

/** Where a card sits, so a wild can fly showing the colour it landed on. */
function describe(game: GameState, id: string): { card: CardModel; color?: PropertyColor } | null {
  for (const p of game.players) {
    const found = [...p.hand, ...p.bank].find((c) => c.id === id);
    if (found) return { card: found };
    for (const set of p.properties) {
      const card = set.cards.find((c) => c.id === id);
      if (card) return { card, color: set.color };
      if (set.house?.id === id) return { card: set.house };
      if (set.hotel?.id === id) return { card: set.hotel };
    }
  }
  return null;
}

/**
 * True when a card changed owner since the previous layout. Used to keep the table
 * on screen for a moment in pass-and-play, so the flight is visible before the device is passed.
 */
export function cardsChangedOwner(before: Map<string, string>, after: Map<string, string>): boolean {
  for (const [id, owner] of after) {
    const prev = before.get(id);
    if (prev && prev !== owner) return true;
  }
  return false;
}

export function cardOwners(game: GameState): Map<string, string> {
  const owners = new Map<string, string>();
  for (const p of game.players) {
    for (const c of [...p.hand, ...p.bank]) owners.set(c.id, p.id);
    for (const set of p.properties) {
      for (const c of set.cards) owners.set(c.id, p.id);
      if (set.house) owners.set(set.house.id, p.id);
      if (set.hotel) owners.set(set.hotel.id, p.id);
    }
  }
  return owners;
}

function FlyingCard({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const w = flight.to.width;
  const dx = flight.from.left + flight.from.width / 2 - (flight.to.left + w / 2);
  const dy = flight.from.top + flight.from.height / 2 - (flight.to.top + flight.to.height / 2);
  const startScale = flight.from.width / w;
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.animate !== "function") {
      done.current(); // no Web Animations support (old browsers, test DOM): just land the card
      return;
    }
    const anim = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${startScale})` },
        { transform: "translate(0px, 0px) scale(1)" },
      ],
      { duration: FLIGHT_MS, delay: flight.delay, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "both" },
    );
    const timer = window.setTimeout(() => done.current(), FLIGHT_MS + flight.delay + 40);
    return () => {
      anim.cancel();
      window.clearTimeout(timer);
    };
  }, [dx, dy, startScale, flight.delay]);
  return (
    <div ref={ref} className="card-flight" aria-hidden style={{ left: flight.to.left, top: flight.to.top, width: w }}>
      <Card card={flight.card} width={w} assignedColor={flight.color} />
    </div>
  );
}

function hideLanded(ids: readonly string[]): void {
  document.querySelectorAll(".board-card-inflight").forEach((el) => el.classList.remove("board-card-inflight"));
  for (const id of ids) {
    document.querySelectorAll<HTMLElement>(`[data-board-card="${CSS.escape(id)}"]`).forEach((el) => {
      if (el.closest(".pp, .hand")) el.classList.add("board-card-inflight");
    });
  }
}

/** Slides cards that jumped — a payment, a steal, a draw — from where they were to where they landed. */
export function CardFlights({ game, boardVisible }: { game: GameState | null; boardVisible: boolean }): ReactNode {
  const spots = useRef<Map<string, Spot>>(new Map());
  const [flights, setFlights] = useState<Flight[]>([]);
  const gameRef = useRef(game);
  gameRef.current = game;

  useLayoutEffect(() => {
    const current = measure();
    if (!boardVisible || current.size === 0) return;
    const prev = spots.current;
    spots.current = current;
    const state = gameRef.current;
    if (!state || prev.size === 0 || prefersReducedMotion()) return;

    const next: Flight[] = [];
    for (const [id, to] of current) {
      const was = prev.get(id);
      // Only cards that crossed between places fly: hand -> table, table -> another player, deck -> hand.
      // A card that stays in the same hand or area is just being re-spaced (e.g. the hand closing the gap
      // after a play) and must stay still, or the whole hand ripples.
      let from: DOMRect | null = null;
      if (was) {
        if (was.inHand !== to.inHand || was.playerId !== to.playerId) from = was.rect;
      } else {
        const origin = to.inHand
          ? rectOf('[data-pile="draw"]')
          : to.playerId
            ? rectOf(`[data-player="${to.playerId}"] [data-hand-origin]`)
            : null;
        if (origin && far(origin, to.rect)) from = origin;
      }
      if (!from) continue;
      const described = describe(state, id);
      if (!described) continue;
      next.push({
        id,
        card: described.card,
        color: described.color,
        from,
        to: to.rect,
        delay: Math.min(next.length, 4) * STAGGER_MS,
      });
    }
    if (next.length > 0) setFlights(next);
  }, [game, boardVisible]);

  useLayoutEffect(() => {
    hideLanded(flights.map((f) => f.id));
  }, [flights]);

  if (flights.length === 0) return null;
  return createPortal(
    <>
      {flights.map((flight) => (
        <FlyingCard
          key={flight.id}
          flight={flight}
          onDone={() => setFlights((list) => list.filter((f) => f.id !== flight.id))}
        />
      ))}
    </>,
    document.body,
  );
}
