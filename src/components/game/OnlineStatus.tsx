import { useNavigate } from "react-router-dom";
import { useGameStore } from "../../store/gameStore";
import { useOnlineStore } from "../../online/onlineStore";
import { Modal } from "../ui/Modal";

/** Banners for online games: connection trouble, absent players and a closed room. */
export function OnlineStatus() {
  const navigate = useNavigate();
  const game = useGameStore((s) => s.game);
  const { role, phase, connection, lobby, code, error, convertToComputer, leave } = useOnlineStore();
  if (!game || game.mode !== "online") return null;

  const away = role === "host" ? (lobby?.seats ?? []).filter((s) => s.kind === "guest" && !s.connected) : [];

  return (
    <>
      {connection !== "ok" && (
        <div className="online-banner warn" role="status">
          {role === "host" ? "Reopening your room…" : "Connection lost – reconnecting to the host…"}
        </div>
      )}
      {connection === "ok" && away.length > 0 && game.status === "playing" && (
        <div className="online-banner" role="status">
          <span>
            <b>{away.map((s) => s.name).join(", ")}</b> {away.length > 1 ? "have" : "has"} lost connection. They can
            rejoin with room code <b>{code}</b>.
          </span>
          <span className="online-actions">
            {away.map((s) => (
              <button key={s.id} className="btn small ghost" onClick={() => convertToComputer(s.id)}>
                Let the computer play {s.name}
              </button>
            ))}
          </span>
        </div>
      )}
      {phase === "closed" && (
        <Modal
          label="Room closed"
          title="The room was closed"
          footer={
            <button
              className="btn primary"
              onClick={() => {
                leave();
                navigate("/");
              }}
            >
              Back to home
            </button>
          }
        >
          <p>{error ?? "The connection to the host was lost."}</p>
        </Modal>
      )}
    </>
  );
}
