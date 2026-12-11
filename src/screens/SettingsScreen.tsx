import { useNavigate } from "react-router-dom";
import { playSound } from "../audio/sound";
import { useGameStore } from "../store/gameStore";
import { useSettings, type AISpeed, type TableTheme } from "../store/settingsStore";

const THEMES: { id: TableTheme; label: string }[] = [
  { id: "felt", label: "Green felt" },
  { id: "wood", label: "Dark wood" },
  { id: "night", label: "Casino night" },
];
const SPEEDS: { id: AISpeed; label: string }[] = [
  { id: "fast", label: "Fast" },
  { id: "normal", label: "Normal" },
  { id: "slow", label: "Slow" },
];

export function SettingsScreen() {
  const navigate = useNavigate();
  const s = useSettings();
  const abandon = useGameStore((g) => g.abandonGame);
  const hasGame = useGameStore((g) => g.game?.status === "playing");
  return (
    <main className="screen felt">
      <div className="screen-inner narrow">
        <header className="screen-head">
          <button className="btn ghost small" onClick={() => navigate(-1)}>
            ← Back
          </button>
          <h1>Settings</h1>
        </header>
        <section className="panel form">
          <div className="field">
            <span>Table</span>
            <div className="theme-grid" role="radiogroup" aria-label="Table theme">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={s.tableTheme === t.id}
                  className={`theme-swatch ${t.id} ${s.tableTheme === t.id ? "on" : ""}`}
                  onClick={() => s.set({ tableTheme: t.id })}
                >
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Sound</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={s.soundEnabled}
                onChange={(e) => {
                  s.set({ soundEnabled: e.target.checked });
                  if (e.target.checked) setTimeout(() => playSound("coin"), 30);
                }}
              />
              <span>{s.soundEnabled ? "On" : "Muted"}</span>
            </label>
          </div>
          <div className="field">
            <span>Computer speed</span>
            <div className="seg" role="radiogroup" aria-label="Computer speed">
              {SPEEDS.map((o) => (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={s.aiSpeed === o.id}
                  className={s.aiSpeed === o.id ? "on" : ""}
                  onClick={() => s.set({ aiSpeed: o.id })}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          {hasGame && (
            <div className="field">
              <span>Saved game</span>
              <button
                className="btn red small"
                onClick={() => {
                  if (confirm("Delete the saved game?")) abandon();
                }}
              >
                Delete saved game
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
