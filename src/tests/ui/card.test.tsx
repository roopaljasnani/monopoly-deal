import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card } from "../../components/Card/Card";
import { uniqueCards } from "../../components/ui/samples";
import { PLAYABLE_DECK_SIZE } from "../../game/cards/cardDefinitions";

describe("<Card />", () => {
  const cards = uniqueCards();

  it("covers the whole 106-card deck", () => {
    expect(cards.reduce((n, c) => n + c.count, 0)).toBe(PLAYABLE_DECK_SIZE);
  });

  it.each(cards.map((c) => [c.card.name, c.card] as const))("renders %s", (_name, card) => {
    const { container } = render(<Card card={card} width={200} />);
    expect(container.querySelector(".dc-cw")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("aria-label");
  });

  it("uses the real printed property names", () => {
    const names = new Set(cards.map((c) => c.card.name));
    for (const n of ["Mediterranean Avenue", "Boardwalk", "Reading Railroad", "Water Works", "Marvin Gardens"]) {
      expect(names.has(n)).toBe(true);
    }
  });

  it("shows no value badge on the multicolour wild", () => {
    const multi = cards.find((c) => c.card.anyColor && c.card.type === "property-wild")!.card;
    const { container } = render(<Card card={multi} />);
    expect(container.querySelector(".dc-badge")).toBeNull();
  });

  it("shows a value badge on a dual wild and a property", () => {
    for (const c of cards.filter((x) => x.card.type === "property-wild" && !x.card.anyColor).slice(0, 2)) {
      const { container, unmount } = render(<Card card={c.card} />);
      expect(container.querySelectorAll(".dc-badge").length).toBeGreaterThan(0);
      unmount();
    }
  });

  it("renders a face-down card without revealing it", () => {
    const { container } = render(<Card card={cards[0]!.card} faceDown />);
    expect(screen.getByLabelText("Face-down card")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Money/);
  });

  it("turns a two-colour Wild so the colour it stands for is on top", () => {
    const wild = uniqueCards().find(
      (c) => c.card.type === "property-wild" && !c.card.anyColor && c.card.colors?.[0] === "pink",
    )!.card;
    const [top, bottom] = wild.colors!;
    const a = render(<Card card={wild} width={200} assignedColor={top!} />);
    expect(a.container.querySelector(".dc-flipwrap")).toBeNull();
    a.unmount();
    const b = render(<Card card={wild} width={200} assignedColor={bottom!} />);
    expect(b.container.querySelector(".dc-flipwrap")).not.toBeNull();
  });
});
