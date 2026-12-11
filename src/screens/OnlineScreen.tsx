import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { CODE_LENGTH, normalizeCode } from "../online/code";
import { useOnlineStore } from "../online/onlineStore";
import { useSettings } from "../store/settingsStore";

/** Host a room or join one with its code. */
export function OnlineScreen() {
  const navigate = useNavigate();
  const { code: linkedCode } = useParams<{ code?: string }>();
  const savedName = useSettings((s) => s.setup.humanName);
  const setSetup = useSettings((s) => s.setSetup);
  const { phase, host, join, error, clearError } = useOnlineStore();
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(normalizeCode(linkedCode ?? ""));
  const [busy, setBusy] = useState<"host" | "join" | null>(null);

  if (phase === "lobby") return <Navigate to="/lobby" replace />;
  if (phase === "playing") return <Navigate to="/game" replace />;

  const nameOk = name.trim().length > 0;
  const remember = () => setSetup({ humanName: name.trim() });
  const doHost = async () => {
    if (!nameOk || busy) return;
    remember();
    setBusy("host");
    const ok = await host(name);
    setBusy(null);
    if (ok) navigate("/lobby");
  };
  const doJoin = async () => {
    if (!nameOk || code.length !== CODE_LENGTH || busy) return;
    remember();
    setBusy("join");
    const ok = await join(code, name);
    setBusy(null);
    if (ok) navigate("/lobby");
  };

  return (
    <main className="screen felt">
      <div className="screen-inner narrow">
        <header className="screen-head">
          <button
            className="btn ghost small"
            onClick={() => {
              clearError();
              navigate("/mode");
            }}
          >
            ← Back
          </button>
          <h1>Play with friends</h1>
        </header>
        <section className="panel form">
          <label className="field">
            <span>Your name</span>
            <input
              value={name}
              maxLength={16}
              placeholder="Enter your name"
              autoFocus={!savedName}
              onChange={(e) => {
                clearError();
                setName(e.target.value);
              }}
            />
          </label>

          <div className="online-split">
            <div className="online-card">
              <h2>Host a game</h2>
              <p className="muted">Start a room and share the code with your friends.</p>
              <button type="button" className="btn primary" disabled={!nameOk || !!busy} onClick={doHost}>
                {busy === "host" ? "Creating room…" : "Create room"}
              </button>
            </div>
            <form
              className="online-card"
              onSubmit={(e) => {
                e.preventDefault();
                void doJoin();
              }}
            >
              <h2>Join a game</h2>
              <p className="muted">Enter the code a friend shared with you.</p>
              <input
                className="code-input"
                value={code}
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={CODE_LENGTH + 2}
                placeholder={"ABCDEFGH".slice(0, CODE_LENGTH)}
                aria-label="Room code"
                onChange={(e) => {
                  clearError();
                  setCode(normalizeCode(e.target.value));
                }}
              />
              <button type="submit" className="btn green" disabled={!nameOk || code.length !== CODE_LENGTH || !!busy}>
                {busy === "join" ? "Joining…" : "Join"}
              </button>
            </form>
          </div>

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
