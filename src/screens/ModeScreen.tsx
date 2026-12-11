import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSettings } from "../store/settingsStore";
import type { GameMode } from "../game/types/game.types";

export function ModeScreen() {
  const navigate = useNavigate();
  const saved = useSettings((s) => s.setup.mode);
  const setSetup = useSettings((s) => s.setSetup);
  const [mode, setMode] = useState<GameMode>(saved);
  const choose = (m: "computer" | "pass-and-play") => {
    setMode(m);
    setSetup({ mode: m });
    navigate(`/setup/${m}`); // picking a mode is the only decision here: go straight on
  };
  return (
    <main className="screen felt mode">
      <div className="screen-inner">
        <header className="screen-head">
          <button className="btn ghost small" onClick={() => navigate("/")}>
            ← Back
          </button>
          <h1>Choose a game mode</h1>
        </header>
        <div className="mode-grid" role="radiogroup" aria-label="Game mode">
          <button
            className={`mode-tile ${mode === "computer" ? "selected" : ""}`}
            role="radio"
            aria-checked={mode === "computer"}
            onClick={() => choose("computer")}
          >
            <ModePicture>
              <ComputerArt />
            </ModePicture>
            <h2>Play Against Computer</h2>
            <p>Challenge 1–4 computer opponents. Pick Easy, Medium or Hard.</p>
            {mode === "computer" && <span className="chip">Selected</span>}
          </button>
          <button
            className={`mode-tile ${mode === "pass-and-play" ? "selected" : ""}`}
            role="radio"
            aria-checked={mode === "pass-and-play"}
            onClick={() => choose("pass-and-play")}
          >
            <ModePicture>
              <PassArt />
            </ModePicture>
            <h2>Pass &amp; Play</h2>
            <p>2–5 friends on one device. Hands are hidden between turns.</p>
            {mode === "pass-and-play" && <span className="chip">Selected</span>}
          </button>
          <button className="mode-tile" role="radio" aria-checked={false} onClick={() => navigate("/online")}>
            <ModePicture>
              <OnlineArt />
            </ModePicture>
            <h2>Play with Friends Online</h2>
            <p>Everyone plays on their own device. Share a room code to join.</p>
          </button>
        </div>
      </div>
    </main>
  );
}

function ModePicture({ children }: { children: React.ReactNode }) {
  return (
    <svg className="mode-art" viewBox="0 0 220 140" aria-hidden="true">
      <rect width="220" height="140" rx="22" fill="#fbfaf2" />
      {children}
    </svg>
  );
}

function ComputerArt() {
  return (
    <>
      <circle cx="48" cy="58" r="16" fill="#f4cb37" />
      <path d="M28 112c2-22 12-32 20-32s18 10 20 32" fill="#2c6b4a" />
      <rect x="92" y="28" width="104" height="72" rx="10" fill="#1d2a1d" />
      <rect x="102" y="38" width="84" height="48" rx="6" fill="#79c83a" />
      <circle cx="128" cy="58" r="4" fill="#1d2a1d" />
      <circle cx="160" cy="58" r="4" fill="#1d2a1d" />
      <path d="M128 72h28" stroke="#1d2a1d" strokeWidth="3" strokeLinecap="round" />
      <rect x="132" y="100" width="24" height="8" rx="2" fill="#1d2a1d" />
      <rect x="118" y="108" width="52" height="6" rx="3" fill="#1d2a1d" />
    </>
  );
}

function PassArt() {
  return (
    <>
      <circle cx="48" cy="52" r="16" fill="#f28a16" />
      <path d="M28 112c2-22 12-32 20-32s18 10 20 32" fill="#2c6b4a" />
      <circle cx="172" cy="52" r="16" fill="#5b8def" />
      <path d="M152 112c2-22 12-32 20-32s18 10 20 32" fill="#2c6b4a" />
      <rect x="90" y="46" width="40" height="64" rx="8" fill="#1d2a1d" />
      <rect x="95" y="54" width="30" height="42" rx="3" fill="#f4cb37" />
      <circle cx="110" cy="102" r="2.5" fill="#fbfaf2" />
    </>
  );
}

function OnlineArt() {
  return (
    <>
      <rect x="28" y="34" width="46" height="76" rx="8" fill="#1d2a1d" />
      <rect x="33" y="42" width="36" height="52" rx="3" fill="#79c83a" />
      <circle cx="51" cy="102" r="2.5" fill="#fbfaf2" />
      <rect x="146" y="34" width="46" height="76" rx="8" fill="#1d2a1d" />
      <rect x="151" y="42" width="36" height="52" rx="3" fill="#f28a16" />
      <circle cx="169" cy="102" r="2.5" fill="#fbfaf2" />
      <path d="M84 70h52" stroke="#d8262d" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 8" />
      <circle cx="110" cy="70" r="8" fill="#d8262d" />
    </>
  );
}
