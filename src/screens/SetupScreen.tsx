import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { AvatarDot, AVATAR_COLORS } from "../components/ui/Avatar";
import { MAX_PLAYERS, MIN_PLAYERS } from "../game/engine/createGame";
import type { Difficulty, GameMode, PlayerConfig } from "../game/types/game.types";
import { useGameStore } from "../store/gameStore";
import { useSettings } from "../store/settingsStore";

const AI_NAMES = ["Penny", "Max", "Dot", "Rex"];
const DIFFS: { id: Difficulty; label: string; blurb: string }[] = [
  { id: "easy", label: "Easy", blurb: "Plays a relaxed, forgiving game." },
  { id: "medium", label: "Medium", blurb: "Balances banking, sets and attacks." },
  { id: "hard", label: "Hard", blurb: "Plans around sets, rent and Just Say No." },
];

function nameError(all: string[]): string | null {
  if (all.some((n) => !n.trim())) return "Every player needs a name.";
  const lower = all.map((n) => n.trim().toLowerCase());
  if (new Set(lower).size !== lower.length) return "Player names must be different.";
  return null;
}

export function SetupScreen() {
  const { mode } = useParams<{ mode: GameMode }>();
  const navigate = useNavigate();
  const startGame = useGameStore((s) => s.startGame);
  const gameInProgress = useGameStore((s) => s.game?.status === "playing");
  const { setup } = useSettings();
  const setSetup = useSettings((s) => s.setSetup);
  const isComputer = mode === "computer";

  const [humanName, setHumanName] = useState(setup.humanName === "You" ? "" : setup.humanName);
  const [touched, setTouched] = useState(false);
  const [aiCount, setAiCount] = useState(setup.aiCount);
  const [difficulty, setDifficulty] = useState<Difficulty>(setup.difficulty);
  const [playerCount, setPlayerCount] = useState(
    Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, setup.passPlayCount || MIN_PLAYERS)),
  );
  const [names, setNames] = useState<string[]>(setup.passPlayNames);
  const [avatars, setAvatars] = useState<string[]>(setup.avatars);

  const rowCount = isComputer ? 1 : playerCount;
  const nameList = isComputer ? [humanName] : names.slice(0, rowCount);

  const error = nameError(isComputer ? [humanName, ...AI_NAMES.slice(0, aiCount)] : nameList);

  if (mode !== "computer" && mode !== "pass-and-play") return <Navigate to="/mode" replace />;

  const cycleAvatar = (i: number) => {
    const next = [...avatars];
    const used = new Set(next.slice(0, isComputer ? aiCount + 1 : rowCount));
    let idx = AVATAR_COLORS.indexOf(next[i] as (typeof AVATAR_COLORS)[number]);
    for (let k = 0; k < AVATAR_COLORS.length; k++) {
      idx = (idx + 1) % AVATAR_COLORS.length;
      const c = AVATAR_COLORS[idx]!;
      if (!used.has(c) || c === next[i]) {
        next[i] = c;
        break;
      }
    }
    setAvatars(next);
  };

  const start = () => {
    if (error) return;
    if (
      gameInProgress &&
      !window.confirm("A game is already in progress. Start a new one? That game will be replaced.")
    )
      return;
    const players: PlayerConfig[] = isComputer
      ? [
          { name: humanName.trim(), type: "human", avatar: avatars[0] ?? "red" },
          ...Array.from({ length: aiCount }, (_, i): PlayerConfig => ({
            name: AI_NAMES[i]!,
            type: "ai",
            difficulty,
            avatar: avatars[i + 1] ?? AVATAR_COLORS[(i + 1) % 5]!,
          })),
        ]
      : nameList.map((n, i): PlayerConfig => ({
          name: n.trim(),
          type: "human",
          avatar: avatars[i] ?? AVATAR_COLORS[i % 5]!,
        }));
    setSetup(
      isComputer
        ? { mode, humanName: humanName.trim(), aiCount, difficulty, avatars }
        : { mode, passPlayNames: [...names], passPlayCount: playerCount, avatars },
    );
    startGame({ mode, players });
    navigate("/game");
  };

  return (
    <main className="screen felt">
      <div className="screen-inner narrow">
        <header className="screen-head">
          <button className="btn ghost small" onClick={() => navigate("/mode")}>
            ← Back
          </button>
          <h1>{isComputer ? "Play Against Computer" : "Pass & Play"}</h1>
        </header>
        <form
          className="panel form"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          {isComputer ? (
            <>
              <div className="field">
                <label htmlFor="human-name">Your name</label>
                <div className="field-row">
                  <button
                    type="button"
                    className="avatar-btn"
                    aria-label="Change colour"
                    onClick={() => cycleAvatar(0)}
                  >
                    <AvatarDot color={avatars[0] ?? "red"} />
                  </button>
                  <input
                    id="human-name"
                    value={humanName}
                    maxLength={16}
                    placeholder="Enter your name"
                    autoFocus
                    onChange={(e) => {
                      setTouched(true);
                      setHumanName(e.target.value);
                    }}
                    onBlur={() => setTouched(true)}
                  />
                </div>
              </div>
              <div className="field">
                <span>Computer opponents</span>
                <div className="seg" role="radiogroup" aria-label="Number of computer opponents">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      type="button"
                      key={n}
                      role="radio"
                      aria-checked={aiCount === n}
                      className={aiCount === n ? "on" : ""}
                      onClick={() => setAiCount(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <small className="muted">{AI_NAMES.slice(0, aiCount).join(", ")}</small>
              </div>
              <div className="field">
                <span>Difficulty</span>
                <div className="seg" role="radiogroup" aria-label="Difficulty">
                  {DIFFS.map((d) => (
                    <button
                      type="button"
                      key={d.id}
                      role="radio"
                      aria-checked={difficulty === d.id}
                      className={difficulty === d.id ? "on" : ""}
                      onClick={() => setDifficulty(d.id)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <small className="muted">{DIFFS.find((d) => d.id === difficulty)!.blurb}</small>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <span>Players</span>
                <div className="seg" role="radiogroup" aria-label="Number of players">
                  {[2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      role="radio"
                      aria-checked={playerCount === n}
                      className={playerCount === n ? "on" : ""}
                      onClick={() => setPlayerCount(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              {nameList.map((n, i) => (
                <div className="field" key={i}>
                  <label htmlFor={`player-name-${i}`}>Player {i + 1}</label>
                  <div className="field-row">
                    <button
                      type="button"
                      className="avatar-btn"
                      aria-label={`Change colour for player ${i + 1}`}
                      onClick={() => cycleAvatar(i)}
                    >
                      <AvatarDot color={avatars[i] ?? "red"} />
                    </button>
                    <input
                      id={`player-name-${i}`}
                      value={n}
                      maxLength={16}
                      onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                  </div>
                </div>
              ))}
            </>
          )}
          {error && (touched || !isComputer) && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {error && !touched && isComputer && <p className="muted">Type your name to begin.</p>}
          <div className="center-row">
            <button type="submit" className="btn primary large" disabled={!!error}>
              Start Game
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
