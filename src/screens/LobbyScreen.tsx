import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Avatar } from "../components/ui/Avatar";
import { useOnlineStore } from "../online/onlineStore";
import { useGameStore } from "../store/gameStore";
import type { Difficulty } from "../game/types/game.types";

const DIFFS: Difficulty[] = ["easy", "medium", "hard"];

/** The waiting room: share the code, see who has joined, and (host) start the game. */
export function LobbyScreen() {
  const navigate = useNavigate();
  const { role, phase, connection, code, lobby, seatId, error, startGame, addComputer, removeSeat, leave } =
    useOnlineStore();
  const localGame = useGameStore((s) => s.game);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  if (phase === "playing") return <Navigate to="/game" replace />;
  if (phase === "idle" && !error) return <Navigate to="/online" replace />;

  const link = `${window.location.origin}${window.location.pathname}#/join/${code}`;
  const copy = async (what: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(what === "code" ? (code ?? "") : link);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      /* clipboard blocked: the code is on screen anyway */
    }
  };
  const share = () => {
    void navigator
      .share?.({ title: "Monopoly Deal", text: `Join my Monopoly Deal game – room ${code}`, url: link })
      .catch(() => {});
  };
  const seats = lobby?.seats ?? [];
  const isHost = role === "host";
  const canStart = isHost && seats.length >= 2 && seats.every((s) => s.connected);
  const leaveRoom = () => {
    leave();
    navigate("/online");
  };

  if (phase === "closed") {
    return (
      <main className="screen felt">
        <div className="screen-inner narrow">
          <section className="panel form">
            <h1>Room closed</h1>
            <p>{error ?? "The room was closed."}</p>
            <div className="center-row">
              <button className="btn primary large" onClick={leaveRoom}>
                Back
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="screen felt">
      <div className="screen-inner narrow">
        <header className="screen-head">
          <button className="btn ghost small" onClick={leaveRoom}>
            ← Leave room
          </button>
          <h1>{isHost ? "Your room" : "Waiting room"}</h1>
        </header>
        <section className="panel form">
          <div className="room-code-box">
            <span className="muted">Room code</span>
            <div className="room-code" aria-label={`Room code ${code}`}>
              {code}
            </div>
            <div className="room-share">
              <button className="btn ghost small" onClick={() => copy("code")}>
                {copied === "code" ? "Copied ✓" : "Copy code"}
              </button>
              <button className="btn ghost small" onClick={() => copy("link")}>
                {copied === "link" ? "Link copied ✓" : "Copy invite link"}
              </button>
              {typeof navigator.share === "function" && (
                <button className="btn ghost small" onClick={share}>
                  Share…
                </button>
              )}
            </div>
          </div>

          {connection === "reconnecting" && (
            <p className="online-banner warn" role="status">
              Reconnecting…
            </p>
          )}

          <h2 className="seat-title">
            Players ({seats.length}/{lobby?.max ?? 5})
          </h2>
          <ul className="seat-list">
            {seats.map((s) => (
              <li key={s.id} className={`seat ${s.connected ? "" : "away"}`}>
                <Avatar player={{ name: s.name, avatar: s.avatar, type: s.kind === "ai" ? "ai" : "human" }} size={34} />
                <b>{s.name}</b>
                <span className="muted">
                  {s.kind === "host"
                    ? "Host"
                    : s.kind === "ai"
                      ? `Computer · ${s.difficulty}`
                      : s.connected
                        ? "Joined"
                        : "Connection lost…"}
                  {s.id === seatId ? " · you" : ""}
                </span>
                {isHost && s.kind !== "host" && (
                  <button
                    className="btn ghost small seat-x"
                    onClick={() => removeSeat(s.id)}
                    aria-label={`Remove ${s.name}`}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>

          {isHost ? (
            <>
              {seats.length < (lobby?.max ?? 5) && (
                <div className="add-computer">
                  <div className="seg" role="radiogroup" aria-label="Computer difficulty">
                    {DIFFS.map((d) => (
                      <button
                        type="button"
                        key={d}
                        role="radio"
                        aria-checked={difficulty === d}
                        className={difficulty === d ? "on" : ""}
                        onClick={() => setDifficulty(d)}
                      >
                        {d[0]!.toUpperCase() + d.slice(1)}
                      </button>
                    ))}
                  </div>
                  <button className="btn ghost" onClick={() => addComputer(difficulty)}>
                    + Add computer
                  </button>
                </div>
              )}
              {startError && (
                <p className="form-error" role="alert">
                  {startError}
                </p>
              )}
              <div className="center-row">
                <button
                  className="btn primary large"
                  disabled={!canStart}
                  onClick={() => {
                    if (
                      localGame?.status === "playing" &&
                      localGame.mode !== "online" &&
                      !window.confirm("A game is already in progress on this device. Start this room and replace it?")
                    )
                      return;
                    setStartError(startGame());
                  }}
                >
                  Start game
                </button>
              </div>
              {!canStart && (
                <p className="muted center">
                  {seats.length < 2
                    ? "Waiting for at least one more player (or add a computer)."
                    : "Waiting for everyone to be connected…"}
                </p>
              )}
            </>
          ) : (
            <p className="muted center">Waiting for the host to start the game…</p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
