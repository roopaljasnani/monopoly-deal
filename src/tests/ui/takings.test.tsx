import { fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HomeScreen } from "../../screens/HomeScreen";
import { GameOverScreen } from "../../screens/GameOverScreen";
import { useGameStore } from "../../store/gameStore";
import { describe, expect, it } from "vitest";
import { PaymentModal, ResponseModal } from "../../components/game/Dialogs";
import { run, scenario } from "../helpers";

describe("taking confirmation", () => {
  it("warns a human with no Just Say No before a property moves", () => {
    let s = scenario({
      confirmTakings: true,
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
    });
    const card = s.players[0]!.hand[0]!;
    const take = s.players[1]!.properties[0]!.cards[0]!;
    s = run(s, { type: "PLAY_SLY_DEAL", playerId: "p1", cardId: card.id, targetId: "p2", targetCardId: take.id });
    expect(s.pending).not.toBeNull();
    // vs the computer there is nothing to hide: warn, then continue on its own.
    render(<ResponseModal game={{ ...s, mode: "computer" }} me={s.players[1]!} />);
    expect(screen.getByRole("alert").textContent).toMatch(/no Just Say No/i);
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  it("keeps showing the game-over screen under StrictMode", () => {
    const s = scenario();
    useGameStore.setState({ game: { ...s, status: "finished", winnerId: "p1" } });
    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/over"]}>
          <Routes>
            <Route path="/over" element={<GameOverScreen />} />
            <Route path="/" element={<div>home</div>} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    expect(screen.queryByText("home")).toBeNull();
    expect(useGameStore.getState().game).not.toBeNull();
  });

  it("Return Home from the game-over screen leaves nothing to resume", async () => {
    const s = scenario();
    useGameStore.setState({ game: { ...s, status: "finished", winnerId: "p1" } });
    render(
      <MemoryRouter initialEntries={["/over"]}>
        <Routes>
          <Route path="/over" element={<GameOverScreen />} />
          <Route path="/" element={<HomeScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Return Home" }));
    expect(await screen.findByRole("button", { name: "Play Now" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume Game" })).toBeNull();
    expect(useGameStore.getState().game).toBeNull();
    expect(localStorage.getItem("monopoly-deal:game")).toBeNull();
  });

  it("Play Again goes straight into the new game, never via Home", async () => {
    const s = scenario();
    useGameStore.setState({ game: { ...s, status: "finished", winnerId: "p1" } });
    render(
      <MemoryRouter initialEntries={["/over"]}>
        <Routes>
          <Route path="/over" element={<GameOverScreen />} />
          <Route path="/game" element={<div>in-game</div>} />
          <Route path="/" element={<HomeScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Play Again" }));
    expect(await screen.findByText("in-game")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume Game" })).toBeNull();
    expect(useGameStore.getState().game?.status).toBe("playing");
  });

  it("warns and holds the payment back when more than the debt is selected", () => {
    let s = scenario({ hands: { p1: ["action-birthday"] }, bank: { p2: ["money-2", "money-3"] } });
    s = run(s, { type: "PLAY_BIRTHDAY", playerId: "p1", cardId: s.players[0]!.hand[0]!.id });
    expect(s.pending?.step).toBe("payment");
    render(<PaymentModal game={s} me={s.players[1]!} />);
    const m3 = screen.getByRole("button", { name: /, M3$/ });
    // the cheapest sufficient payment (M2) is already selected and can be paid straight away
    expect(screen.getByRole("button", { name: /^Pay M2/ })).toBeEnabled();
    fireEvent.click(m3); // now M5 for a M2 debt
    expect(screen.getByRole("alert").textContent).toMatch(/more than you owe/i);
    expect(screen.getByRole("button", { name: /^Pay M5/ })).toBeDisabled();
    fireEvent.click(m3);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /^Pay M2/ })).toBeEnabled();
  });

  it("Pass & Play: the screen is identical with or without a Just Say No, and always needs a click", () => {
    const base = {
      confirmTakings: true,
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "green" as const, cards: ["property-green-1"] }] },
    };
    const shot = (extraHand: string[]) => {
      let s = scenario({ ...base, hands: { ...base.hands, p2: extraHand } });
      s = run(s, {
        type: "PLAY_SLY_DEAL",
        playerId: "p1",
        cardId: s.players[0]!.hand[0]!.id,
        targetId: "p2",
        targetCardId: s.players[1]!.properties[0]!.cards[0]!.id,
      });
      const { container, unmount } = render(<ResponseModal game={s} me={s.players[1]!} />);
      const text = container.textContent ?? "";
      const buttons = [...container.querySelectorAll("button")].map((b) => b.textContent);
      const hasTimer = !!container.querySelector(".resp-timer");
      const hasAlert = !!container.querySelector('[role="alert"]');
      unmount();
      return { text, buttons, hasTimer, hasAlert };
    };
    const without = shot([]);
    const withJsn = shot(["action-just-say-no"]);
    expect(without.hasTimer).toBe(false);
    expect(without.hasAlert).toBe(false);
    expect(without.buttons).toEqual(["Allow it"]);
    expect(withJsn.buttons).toEqual(["Just Say No!", "Allow it"]);
    expect(without.text).toBe(withJsn.text.replace("Just Say No!", "")); // same wording either way; the count isn't shown
  });

  it("on your own device, a taking with no Just Say No warns and continues itself", () => {
    let s = scenario({
      confirmTakings: true,
      hands: { p1: ["action-sly-deal"] },
      sets: { p2: [{ color: "green", cards: ["property-green-1"] }] },
    });
    s = run(s, {
      type: "PLAY_SLY_DEAL",
      playerId: "p1",
      cardId: s.players[0]!.hand[0]!.id,
      targetId: "p2",
      targetCardId: s.players[1]!.properties[0]!.cards[0]!.id,
    });
    render(<ResponseModal game={{ ...s, mode: "online" }} me={s.players[1]!} />);
    expect(screen.getByRole("alert").textContent).toMatch(/no Just Say No/i);
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Just Say No!" })).toBeNull();
  });

  it("will not pay a House while its Hotel stays behind", () => {
    let s = scenario({
      hands: { p1: ["action-birthday"] },
      sets: {
        p2: [
          {
            color: "green",
            cards: ["property-green-1", "property-green-2", "property-green-3"],
            house: "house",
            hotel: "hotel",
          },
        ],
      },
    });
    s = run(s, { type: "PLAY_BIRTHDAY", playerId: "p1", cardId: s.players[0]!.hand[0]!.id });
    render(<PaymentModal game={s} me={s.players[1]!} />);
    const house = screen.getByRole("button", { name: /House, M3/ });
    const hotel = screen.getByRole("button", { name: /Hotel, M4/ });
    if (hotel.getAttribute("aria-pressed") === "true") fireEvent.click(hotel);
    expect(house).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(house);
    expect(house).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/Select the Hotel first/i)).toBeInTheDocument();
    fireEvent.click(hotel);
    fireEvent.click(house);
    expect(house).toHaveAttribute("aria-pressed", "true");
    expect(hotel).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(hotel);
    expect(hotel).toHaveAttribute("aria-pressed", "false");
    expect(house).toHaveAttribute("aria-pressed", "false");
  });
});
