import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GameScreen } from "../../screens/GameScreen";
import { useGameStore } from "../../store/gameStore";
import { scenario } from "../helpers";

const dt = () => ({
  data: {} as Record<string, string>,
  setData(k: string, v: string) {
    this.data[k] = v;
  },
  getData(k: string) {
    return this.data[k];
  },
  effectAllowed: "",
  dropEffect: "",
});

function drag(source: HTMLElement, target: HTMLElement) {
  const d = dt();
  fireEvent(source, Object.assign(createEvent.dragStart(source), { dataTransfer: d }));
  return act(async () => {
    await new Promise((r) => setTimeout(r, 5)); // provider starts dragging on next tick
  }).then(() => {
    fireEvent(target, Object.assign(createEvent.dragOver(target), { dataTransfer: d }));
    fireEvent(target, Object.assign(createEvent.drop(target), { dataTransfer: d }));
  });
}

function mount() {
  render(
    <MemoryRouter initialEntries={["/game"]}>
      <Routes>
        <Route path="/game" element={<GameScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

describe("drag and drop", () => {
  const load = (spec: Parameters<typeof scenario>[0]) => {
    useGameStore.setState({ game: scenario(spec), readyPlayerId: "p1", lastError: null });
    mount();
  };

  it("shows how many plays are left", () => {
    load({ hands: { p1: ["money-5"] } });
    expect(screen.getByRole("status", { name: "3 of 3 plays remaining" })).toBeInTheDocument();
  });

  it("banks a money card with one click, no panel", async () => {
    load({ hands: { p1: ["money-5"] } });
    fireEvent.click(screen.getByRole("button", { name: /Money, worth M5/ }));
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.bank).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("places a plain property with one click, but still asks for a Wild's colour", async () => {
    load({ hands: { p1: ["property-green-1", "wild-red-yellow"] } });
    const [prop, wild] = useGameStore.getState().game!.players[0]!.hand;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(prop!.name, "i") }));
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.properties).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(wild!.name.split(" ")[0]!, "i") }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(useGameStore.getState().game!.players[0]!.properties).toHaveLength(1);
  });

  it("banks a House straight away when there is no complete set, but keeps Just Say No in hand", async () => {
    load({ hands: { p1: ["house", "action-just-say-no"] } });
    const [house, jsn] = useGameStore.getState().game!.players[0]!.hand;
    fireEvent.click(screen.getByRole("button", { name: /House/i }));
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.bank.map((c) => c.id)).toEqual([house!.id]));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Just Say No/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(useGameStore.getState().game!.players[0]!.hand.map((c) => c.id)).toContain(jsn!.id);
  });

  it("Debt Collector against a single opponent needs no player picking", async () => {
    load({ hands: { p1: ["action-debt-collector"] }, bank: { p2: ["money-5"] } });
    fireEvent.click(screen.getByRole("button", { name: /Debt Collector/i }));
    const go = await screen.findByRole("button", { name: /Collect M5 from Player 2/ });
    fireEvent.click(go);
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.bank.length).toBe(1));
  });

  it("Sly Deal with a single stealable property skips the picking", async () => {
    load({ hands: { p1: ["action-sly-deal"] }, sets: { p2: [{ color: "green", cards: ["property-green-1"] }] } });
    fireEvent.click(screen.getByRole("button", { name: /Sly Deal/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^Steal / }));
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.properties).toHaveLength(1));
  });

  it("shows how far along each colour is when choosing a Wild's colour", async () => {
    load({
      hands: { p1: ["wild-multicolor"] },
      sets: {
        p1: [
          { color: "orange", cards: ["property-orange-1"] },
          { color: "green", cards: ["property-green-1", "property-green-2", "property-green-3"] },
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Wild/i }));
    const orange = await screen.findByRole("button", { name: /Orange/ });
    expect(orange.textContent).toContain("1/3");
    expect(screen.getByRole("button", { name: /Green/ }).textContent).toContain("Complete");
    expect(screen.getByRole("button", { name: /Brown/ }).textContent).toContain("0/2");
  });

  it("puts the main action in the footer row, left of the secondary Bank / Cancel buttons", async () => {
    load({
      hands: { p1: ["rent-red-yellow"] },
      sets: { p1: [{ color: "red", cards: ["property-red-1"] }] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Rent/i }));
    const charge = await screen.findByRole("button", { name: "Charge rent" });
    const footer = charge.closest(".modal-footer")!;
    expect(footer).not.toBeNull();
    const labels = [...footer.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toEqual(["Charge rent", "Bank it instead (M1)", "Cancel"]);
  });

  it("a Wild that wins the game is played at once, with no colour question", async () => {
    load({
      hands: { p1: ["wild-railroad-utility"] },
      sets: {
        p1: [
          { color: "yellow", cards: ["property-yellow-1", "property-yellow-2", "property-yellow-3"] },
          { color: "green", cards: ["property-green-1", "property-green-2", "property-green-3"] },
          { color: "utility", cards: ["property-utility-1"] },
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Wild/i }));
    await waitFor(() => expect(useGameStore.getState().game!.status).toBe("finished"));
  });

  it("offers the set-completing colour as the main action", async () => {
    load({
      hands: { p1: ["wild-railroad-utility"] },
      sets: { p1: [{ color: "utility", cards: ["property-utility-1"] }] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Wild/i }));
    expect(await screen.findByRole("button", { name: /Complete the Utility set/ })).toBeInTheDocument();
  });

  it("Pass & Play: after someone else settles your last-play action, your turn ends without a hand-back", async () => {
    const g = scenario({ hands: { p1: ["money-1"], p2: ["money-2"] } });
    g.turn.playsRemaining = 0;
    useGameStore.setState({ game: g, readyPlayerId: null, lastError: null }); // device is in the privacy gate
    mount();
    await waitFor(() => expect(useGameStore.getState().game!.activePlayerIndex).toBe(1), { timeout: 2000 });
  });

  it("offers every colour a Wild would complete as a main action", async () => {
    load({
      hands: { p1: ["wild-green-railroad"] },
      sets: {
        p1: [
          { color: "green", cards: ["property-green-1", "property-green-2"] },
          { color: "railroad", cards: ["property-railroad-1", "property-railroad-2", "property-railroad-3"] },
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Wild/i }));
    expect(await screen.findByRole("button", { name: /Complete the Green set/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Complete the Railroad set/ })).toBeInTheDocument();
  });

  it("ends the turn by itself once the hand is empty", async () => {
    load({ hands: { p1: ["money-5"] } });
    fireEvent.click(screen.getByRole("button", { name: /Money, worth M5/ }));
    await waitFor(() => expect(useGameStore.getState().game!.activePlayerIndex).toBe(1), { timeout: 4000 });
    // not refilled now: the draw of 5 happens at the start of their next turn
    expect(useGameStore.getState().game!.players[0]!.hand).toHaveLength(0);
  }, 8000);

  it("explains why the Multicolour Wild can't move off on its own, on click and on drag", async () => {
    load({
      wildsNeedAProperty: true,
      sets: { p1: [{ color: "railroad", cards: ["property-railroad-1", "wild-multicolor"] }] },
    });
    const wild = screen.getByRole("button", { name: /Multicolour Wild/ });
    // click: the dialog opens and says what is missing
    fireEvent.click(wild);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toMatch(/can't sit on its own/i);
    expect(dialog.textContent).toMatch(/Play a property first/);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    // drag: nowhere valid to drop it, so it says so instead of snapping back silently
    fireEvent(wild, Object.assign(createEvent.dragStart(wild), { dataTransfer: dt() }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    fireEvent(wild, Object.assign(createEvent.dragEnd(wild), { dataTransfer: dt() }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/can't sit on its own/i);
  });

  it("drops a money card on the bank to bank it", async () => {
    load({ hands: { p1: ["money-5"] } });
    const card = screen.getByRole("button", { name: /Money, worth M5/ });
    const bank = [...document.querySelectorAll(".bank")].at(-1)!;
    await drag(card, bank as HTMLElement);
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.bank).toHaveLength(1));
    expect(useGameStore.getState().game!.turn.playsRemaining).toBe(2);
    expect(screen.getByRole("status", { name: "2 of 3 plays remaining" })).toBeInTheDocument();
  });

  it("drops a property onto its own set", async () => {
    load({ hands: { p1: ["property-red-2"] }, sets: { p1: [{ color: "red", cards: ["property-red-1"] }] } });
    const card = screen.getByRole("button", { name: /Indiana Avenue/ });
    const set = document.querySelectorAll(".pset")[0]!;
    await drag(card, set as HTMLElement);
    await waitFor(() => expect(useGameStore.getState().game!.players[0]!.properties[0]!.cards).toHaveLength(2));
  });

  it("does not let a property be dropped on the bank", async () => {
    load({ hands: { p1: ["property-red-2"] } });
    await drag(
      screen.getByRole("button", { name: /Indiana Avenue/ }),
      [...document.querySelectorAll(".bank")].at(-1) as HTMLElement,
    );
    expect(useGameStore.getState().game!.players[0]!.hand).toHaveLength(1);
  });

  it("moves a wild between sets by dragging", async () => {
    load({
      sets: {
        p1: [
          { color: "red", cards: ["wild-red-yellow"] },
          { color: "yellow", cards: ["property-yellow-1"] },
        ],
      },
    });
    const wild = await screen.findByRole("button", { name: /Red \/ Yellow Wild/ });
    const sets = document.querySelectorAll(".pset");
    await drag(wild, sets[1] as HTMLElement);
    await waitFor(() => {
      const sets2 = useGameStore.getState().game!.players[0]!.properties;
      expect(sets2.find((s) => s.color === "yellow")!.cards).toHaveLength(2);
    });
  });
});

describe("end of turn", () => {
  it("ends the turn automatically after the third play", async () => {
    useGameStore.setState({
      game: scenario({ hands: { p1: ["money-1", "money-2", "money-3"] } }),
      readyPlayerId: "p1",
      lastError: null,
    });
    mount();
    const g = () => useGameStore.getState();
    for (const id of ["money-1", "money-2", "money-3"]) {
      g().dispatch({
        type: "BANK",
        playerId: "p1",
        cardId: g().game!.players[0]!.hand.find((c) => c.definitionId === id)!.id,
      });
    }
    expect(g().game!.turn.playsRemaining).toBe(0);
    await waitFor(() => expect(g().game!.activePlayerIndex).toBe(1), { timeout: 4000 });
  });
});
