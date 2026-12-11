import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GuestClient } from "../../online/guestClient";
import { createMemoryNetwork } from "../../online/memoryTransport";
import { transports, useOnlineStore } from "../../online/onlineStore";
import { loadSession } from "../../online/session";
import { GameScreen } from "../../screens/GameScreen";
import { HomeScreen } from "../../screens/HomeScreen";
import { LobbyScreen } from "../../screens/LobbyScreen";
import { OnlineScreen } from "../../screens/OnlineScreen";
import { useGameStore } from "../../store/gameStore";
import { useSettings } from "../../store/settingsStore";

let net: ReturnType<typeof createMemoryNetwork>;

function app(initial: string) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/online" element={<OnlineScreen />} />
        <Route path="/join/:code" element={<OnlineScreen />} />
        <Route path="/lobby" element={<LobbyScreen />} />
        <Route path="/game" element={<GameScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  net = createMemoryNetwork();
  transports.host = () => net.hostTransport();
  transports.guest = () => net.guestTransport();
  useOnlineStore.getState().leave();
  useGameStore.setState({ game: null, remote: null, localPlayerId: null, readyPlayerId: null, lastError: null });
  useSettings.getState().setSetup({ humanName: "" });
});
afterEach(() => {
  cleanup();
  useOnlineStore.getState().leave();
});

describe("online screens", () => {
  it("hosts a room, shows who joins, fills a seat with a computer and starts the game", async () => {
    const user = userEvent.setup();
    app("/online");
    await user.type(screen.getByPlaceholderText("Enter your name"), "Hosty");
    await user.click(screen.getByRole("button", { name: "Create room" }));
    const codeEl = await screen.findByLabelText(/Room code [A-Z0-9]{6}/);
    const code = codeEl.textContent!;
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    expect(screen.getByRole("button", { name: "Start game" })).toBeDisabled();

    // a friend joins with the code
    const seen: string[] = [];
    const friend = new GuestClient({
      transport: net.guestTransport(),
      code,
      clientId: "friend-1",
      name: "Fran",
      pingMs: 0,
      handlers: {
        onLobby: (l) => seen.push(l.seats.map((s) => s.name).join()),
        onState: () => {},
        onStatus: () => {},
        onError: () => {},
        onRejected: () => {},
        onClosed: () => {},
      },
    });
    await act(async () => {
      await friend.start();
    });
    expect(await screen.findByText("Fran")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start game" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "+ Add computer" }));
    expect(await screen.findByText(/Computer · medium/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start game" }));
    await waitFor(() => expect(useGameStore.getState().game?.mode).toBe("online"));
    expect(useGameStore.getState().game!.players.map((p) => p.name)).toEqual(["Hosty", "Fran", "Penny"]);
    expect(useGameStore.getState().localPlayerId).toBe("p1");
    // the host's own screen is the game, with no "pass the device" gate
    expect(await screen.findByRole("list", { name: "Your hand" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I'm Ready" })).toBeNull();
    expect(loadSession()?.role).toBe("host");
    friend.leave();
  });

  it("joins with a code, lands in the lobby and then in the game when the host starts", async () => {
    // a real host room on the same in-memory network, driven through the store of... another host (a bare room)
    const { HostRoom } = await import("../../online/hostRoom");
    const { createGame } = await import("../../game/engine/createGame");
    const { tryApplyCommand } = await import("../../game/engine/gameReducer");
    let g: ReturnType<typeof createGame> | null = null;
    const subs = new Set<() => void>();
    const room = new HostRoom({
      code: "KQXZTM",
      hostName: "Hostess",
      transport: net.hostTransport(),
      silenceTimeoutMs: 0,
      lobbyGraceMs: 0,
      access: {
        getGame: () => g,
        applyRemote: (cmd) => {
          const r = tryApplyCommand(g!, cmd);
          if (!r.ok) return r.error;
          g = r.state;
          subs.forEach((f) => f());
          return null;
        },
        subscribe: (cb) => (subs.add(cb), () => subs.delete(cb)),
        start: (config) => {
          g = createGame({ ...config, seed: 3 });
          subs.forEach((f) => f());
        },
        convertToAI: () => {},
      },
    });
    await room.open();

    const user = userEvent.setup();
    app("/join/KQXZTM");
    expect(screen.getByLabelText("Room code")).toHaveValue("KQXZTM"); // prefilled from the invite link
    await user.type(screen.getByPlaceholderText("Enter your name"), "Guesty");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByText(/Waiting for the host/)).toBeInTheDocument();
    expect(screen.getByText("Hostess")).toBeInTheDocument();
    expect(loadSession()).toMatchObject({ role: "guest", code: "KQXZTM" });

    await act(async () => {
      room.startGame();
      await new Promise((r) => setTimeout(r, 20));
    });
    // the guest now sees the table: own hand, no pass-the-device gate
    expect(await screen.findByRole("list", { name: "Your hand" })).toBeInTheDocument();
    expect(useGameStore.getState().localPlayerId).toBe("p2");
    expect(useGameStore.getState().game!.players[0]!.hand.every((c) => c.type === "hidden")).toBe(true);
    room.close();
  });

  it("explains a code that doesn't exist and keeps the Join button off until the code is complete", async () => {
    const user = userEvent.setup();
    app("/online");
    await user.type(screen.getByPlaceholderText("Enter your name"), "Guesty");
    const join = screen.getByRole("button", { name: "Join" });
    expect(join).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "zzzzzz" } });
    expect(join).toBeEnabled();
    await user.click(join);
    expect(await screen.findByRole("alert")).toHaveTextContent(/No such room|No room/i);
  });
});
