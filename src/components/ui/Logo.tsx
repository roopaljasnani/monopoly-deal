import { artUrl } from "../Card/art";

/** Original wordmark (no Hasbro assets). Swap `src/assets/card-art/dealer.svg` to change the mascot. */
export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className={`logo ${compact ? "compact" : ""}`}>
      <img className="logo-mascot" src={artUrl("dealer")} alt="" draggable={false} />
      <div className="logo-words">
        <span className="logo-top">MONOPOLY</span>
        <span className="logo-deal">DEAL</span>
        {!compact && <span className="logo-sub">The Fast-Dealing Property Trading Game</span>}
      </div>
    </div>
  );
}
