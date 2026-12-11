import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card/Card";
import { Logo } from "../components/ui/Logo";
import { sampleCard } from "../components/ui/samples";
import { useGameStore } from "../store/gameStore";
import { clearSession, loadSession } from "../online/session";
import { useOnlineStore } from "../online/onlineStore";

const FAN = ["wild-multicolor", "action-deal-breaker", "property-green-1", "money-10", "rent-any"];

export function HomeScreen() {
  const navigate = useNavigate();
  const game = useGameStore((s) => s.game);
  const abandon = useGameStore((s) => s.abandonGame);
  const canResume = game?.status === "playing";
  // An online game you were in before a reload/closing the tab: offer to hop back in.
  const onlineRole = useOnlineStore((o) => o.role);
  const resumeOnline = useOnlineStore((o) => o.resume);
  const [rejoining, setRejoining] = useState(false);
  const [rejoinError, setRejoinError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const saved = !canResume && !onlineRole && !forgot ? loadSession() : null;
  const rejoin = async () => {
    setRejoining(true);
    setRejoinError(null);
    const ok = await resumeOnline();
    setRejoining(false);
    if (ok) navigate("/lobby");
    else setRejoinError(useOnlineStore.getState().error ?? "That room isn't available any more.");
  };
  useEffect(() => {
    if (game?.status === "finished") abandon(); // stale finished game – nothing to resume
  }, [game?.status, abandon]);
  return (
    <main className="screen felt home">
      <div className="screen-inner home-inner">
        <Logo />
        <div className="home-fan" aria-hidden>
          {FAN.map((id, i) => (
            <div key={id} className="fan-card" style={{ ["--i" as string]: i - 2 }}>
              <Card card={sampleCard(id)} width="100%" />
            </div>
          ))}
        </div>
        <div className="home-actions">
          {canResume && (
            <button className="btn green large" onClick={() => navigate("/game")}>
              Resume Game
            </button>
          )}
          {saved?.role === "guest" && (
            <>
              <button className="btn green large" disabled={rejoining} onClick={rejoin}>
                {rejoining ? "Rejoining…" : `Rejoin room ${saved.code}`}
              </button>
              <button
                className="btn ghost small"
                onClick={() => {
                  clearSession();
                  setForgot(true);
                  setRejoinError(null);
                }}
              >
                Forget this room
              </button>
              {rejoinError && (
                <p className="form-error" role="alert">
                  {rejoinError}
                </p>
              )}
            </>
          )}
          <button className="btn primary large" onClick={() => navigate("/mode")}>
            Play Now
          </button>
          <div className="home-secondary">
            <Link className="btn ghost" to="/how-to-play">
              How to Play
            </Link>
            <Link className="btn ghost" to="/rules">
              Game Rules
            </Link>
            <Link className="btn ghost" to="/settings">
              Settings
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
