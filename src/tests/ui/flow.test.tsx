import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GameScreen } from "../../screens/GameScreen";
import { HomeScreen } from "../../screens/HomeScreen";
import { ModeScreen } from "../../screens/ModeScreen";
import { SetupScreen } from "../../screens/SetupScreen";
import { useGameStore } from "../../store/gameStore";
import { useSettings } from "../../store/settingsStore";

function app(initial: string) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/mode" element={<ModeScreen />} />
        <Route path="/setup/:mode" element={<SetupScreen />} />
        <Route path="/game" element={<GameScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  useGameStore.setState({ game: null, readyPlayerId: null, lastError: null, localPlayerId: null, remote: null });
});
afterEach(cleanup);

describe("landing → setup → game", () => {
  it("shows the landing screen with the primary actions", () => {
    app("/");
    expect(screen.getAllByText("MONOPOLY").length).toBeGreaterThan(0);
    expect(screen.getByText("The Fast-Dealing Property Trading Game")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play Now" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "How to Play" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Game Rules" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toBeInTheDocument();
  });

  it("choosing a mode goes straight to its setup (no extra Continue click)", async () => {
    const user = userEvent.setup();
    app("/mode");
    await user.click(screen.getByRole("radio", { name: /Play Against Computer/ }));
    expect(await screen.findByPlaceholderText("Enter your name")).toBeInTheDocument();
  });

  it("pressing Enter in the name box starts the game", async () => {
    const user = userEvent.setup();
    app("/setup/computer");
    await user.type(screen.getByPlaceholderText("Enter your name"), "Sam{Enter}");
    await waitFor(() => expect(useGameStore.getState().game?.players[0]?.name).toBe("Sam"));
    useSettings.getState().setSetup({ humanName: "" }); // don't leak into the next test
  });

  it("starts a computer game and lets the human draw", async () => {
    const user = userEvent.setup();
    app("/setup/computer");
    expect(screen.getByRole("button", { name: "Start Game" })).toBeDisabled(); // must enter a name first
    await user.type(screen.getByPlaceholderText("Enter your name"), "Sam");
    await user.click(screen.getByRole("button", { name: "Start Game" }));
    expect((await screen.findAllByText(/drawing 2 cards/i)).length).toBeGreaterThan(0);
    const game = useGameStore.getState().game!;
    expect(game.players).toHaveLength(2);
    expect(game.players[0]!.hand).toHaveLength(5);
    expect(game.players[0]!.name).toBe("Sam");
    // the draw happens automatically after a short message
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.hand).toHaveLength(7), { timeout: 3000 });
    expect(screen.getByRole("list", { name: "Your hand" })).toBeInTheDocument();
  });

  it("validates empty names", async () => {
    const user = userEvent.setup();
    app("/setup/computer");
    const box = screen.getByRole("textbox");
    await user.type(box, "A");
    await user.clear(box);
    expect(screen.getByRole("alert")).toHaveTextContent(/name/i);
    expect(screen.getByRole("button", { name: "Start Game" })).toBeDisabled();
  });

  it("offers 2–5 pass & play players and rejects duplicate names", async () => {
    const user = userEvent.setup();
    app("/setup/pass-and-play");
    expect(screen.getByRole("radio", { name: "5" })).toBeInTheDocument();
    const boxes = screen.getAllByRole("textbox");
    await user.clear(boxes[1]!);
    await user.type(boxes[1]!, boxes[0]!.getAttribute("value") ?? "Player 1");
    expect(screen.getByRole("alert")).toHaveTextContent(/different/i);
  });
});

describe("pass & play privacy", () => {
  it("hides hands behind a pass-the-device screen until ready", async () => {
    const user = userEvent.setup();
    useGameStore.getState().startGame({
      mode: "pass-and-play",
      players: [
        { name: "Ann", type: "human", avatar: "red" },
        { name: "Bo", type: "human", avatar: "blue" },
      ],
    });
    app("/game");
    expect(screen.getByRole("heading", { name: "Pass the device to Ann" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Your hand" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "I'm Ready" }));
    expect(screen.getByRole("list", { name: "Your hand" })).toBeInTheDocument();

    // After Ann's whole turn, Bo must get a fresh privacy screen.
    const g = () => useGameStore.getState();
    g().dispatch({ type: "DRAW", playerId: "p1" });
    g().dispatch({ type: "END_TURN", playerId: "p1" });
    // hand may be >7? only 7 after drawing 2 → ok
    expect(await screen.findByRole("heading", { name: "Pass the device to Bo" })).toBeInTheDocument();
    expect(within(document.body).queryByRole("list", { name: "Your hand" })).toBeNull();
  });
});

describe("resume", () => {
  const start = () =>
    useGameStore.getState().startGame({
      mode: "computer",
      players: [
        { name: "Sam", type: "human", avatar: "red" },
        { name: "Penny", type: "ai", difficulty: "easy", avatar: "blue" },
      ],
    });

  it("starting a local game drops a leftover online relay", () => {
    useGameStore.setState({ remote: () => true, localPlayerId: "p2" });
    start();
    expect(useGameStore.getState().remote).toBeNull();
    expect(useGameStore.getState().localPlayerId).toBeNull();
    expect(useGameStore.getState().dispatch({ type: "DRAW", playerId: "p1" })).toBe(true);
  });

  it("offers Resume only for a game in progress", () => {
    start();
    app("/");
    expect(screen.getByRole("button", { name: "Resume Game" })).toBeInTheDocument();
  });

  it("never offers Resume for a finished game, and forgets it", async () => {
    start();
    const g = useGameStore.getState().game!;
    useGameStore.setState({ game: { ...g, status: "finished", winnerId: "p1" } });
    app("/");
    expect(screen.queryByRole("button", { name: "Resume Game" })).toBeNull();
    await waitFor(() => expect(useGameStore.getState().game).toBeNull());
    expect(localStorage.getItem("monopoly-deal:game")).toBeNull();
  });
});
