import { useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { playSound } from "../audio/sound";
import { Card } from "../components/Card/Card";
import { Avatar } from "../components/ui/Avatar";
import { PROPERTY_GROUPS } from "../game/cards/propertyGroups";
import { bankTotal, completeSetCount } from "../game/engine/selectors";
import { completeSets } from "../game/engine/properties";
import { useGameStore } from "../store/gameStore";
import { useOnlineStore } from "../online/onlineStore";

export function GameOverScreen() {
  const navigate = useNavigate();
  const game = useGameStore((s) => s.game);
  const startGame = useGameStore((s) => s.startGame);
  const abandon = useGameStore((s) => s.abandonGame);
  const onlineRole = useOnlineStore((o) => o.role);
  const playAgainOnline = useOnlineStore((o) => o.playAgain);
  useEffect(() => {
    if (game?.status === "finished") playSound("win");
  }, [game?.status]);
  // A finished game is never resumable. It is forgotten when the player leaves via a button here or
  // lands on Home (which abandons stale finished games) – not in an unmount cleanup, because React
  // StrictMode runs that cleanup right after mount and would wipe the result before it is shown.
  // "Play Again" swaps in a fresh game before the route changes – follow it into the new game
  // instead of bouncing through Home (which would show a Resume button).
  if (game?.status === "playing") return <Navigate to="/game" replace />;
  if (!game || game.status !== "finished") return <Navigate to="/" replace />;
  const winner = game.players.find((p) => p.id === game.winnerId) ?? game.players[0]!;
  const standings = [...game.players].sort(
    (a, b) =>
      (b.id === winner.id ? 1 : 0) - (a.id === winner.id ? 1 : 0) ||
      completeSetCount(b, game) - completeSetCount(a, game) ||
      bankTotal(b) - bankTotal(a),
  );
  const winSets = completeSets(winner, game.rules);
  const again = () => {
    if (game.mode === "online") {
      playAgainOnline(); // host: deal a new game to the same seats; everyone is moved along
      return;
    }
    startGame({
      mode: game.mode,
      players: game.players.map((p) => ({
        name: p.name,
        type: p.type,
        avatar: p.avatar,
        ...(p.difficulty ? { difficulty: p.difficulty } : {}),
      })),
      rules: game.rules,
    });
    navigate("/game");
  };
  return (
    <main className="screen felt">
      <div className="screen-inner narrow over">
        <h1 className="over-title">
          🏆 {winner.name} {winner.name.trim().toLowerCase() === "you" ? "win" : "wins"}!
        </h1>
        <div className="over-avatar">
          <Avatar player={winner} size={72} />
        </div>
        <p className="muted">Three complete sets of different colours.</p>
        <div className="over-sets">
          {winSets.map((s) => (
            <div key={s.id} className="over-set">
              <div className="over-set-label">{PROPERTY_GROUPS[s.color].label}</div>
              <div className="stack">
                {s.cards.map((c) => (
                  <Card key={c.id} card={c} className="stack-card" />
                ))}
              </div>
            </div>
          ))}
        </div>
        <section className="panel standings">
          <h2>Final standings</h2>
          <ol>
            {standings.map((p, i) => (
              <li key={p.id}>
                <span className="rank">{i + 1}</span>
                <Avatar player={p} size={30} />
                <b>{p.name}</b>
                <span className="muted">
                  {completeSetCount(p, game)} complete set{completeSetCount(p, game) === 1 ? "" : "s"} · bank M
                  {bankTotal(p)}
                </span>
              </li>
            ))}
          </ol>
        </section>
        <div className="center-row">
          {game.mode === "online" && onlineRole !== "host" ? (
            <p className="muted">Waiting for the host to start another game…</p>
          ) : (
            <button className="btn primary large" onClick={again}>
              Play Again
            </button>
          )}
          <button
            className="btn ghost large"
            onClick={() => {
              abandon();
              navigate("/");
            }}
          >
            Return Home
          </button>
        </div>
      </div>
    </main>
  );
}
