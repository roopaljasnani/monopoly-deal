import type { ReactNode } from "react";
import { useDropZone } from "./dnd";

/** The middle of the table: drop any card here to choose how to play it. */
export function PlayZone({ children }: { children: ReactNode }) {
  const dz = useDropZone({ kind: "play" });
  return (
    <div className={`play-zone ${dz.className}`} {...dz.props}>
      {children}
      {dz.className && <div className="dz-hint">Drop to choose how to play</div>}
    </div>
  );
}
