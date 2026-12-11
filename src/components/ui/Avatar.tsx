import type { Player } from "../../game/types/game.types";

export const AVATAR_COLORS = ["red", "blue", "green", "orange", "purple"] as const;

export function Avatar({ player, size = 36 }: { player: Pick<Player, "name" | "avatar" | "type">; size?: number }) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.46, background: `var(--av-${player.avatar})` }}
      aria-hidden
    >
      {player.type === "ai" ? "🤖" : player.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function AvatarDot({ color, size = 28 }: { color: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: `var(--av-${color})` }} aria-hidden />
  );
}
