import { createContext, useContext, useRef, useState, type DragEvent, type ReactNode } from "react";

/** A place a dragged card can be dropped. */
export type Zone = { kind: "bank" } | { kind: "set"; setId: string } | { kind: "properties" } | { kind: "play" };
export interface Dragging {
  cardId: string;
  from: "hand" | "table";
}

interface DndApi {
  dragging: Dragging | null;
  start: (d: Dragging) => void;
  end: () => void;
  /** Can the card being dragged be dropped here? */
  canDrop: (zone: Zone) => boolean;
  drop: (zone: Zone) => void;
}

const Ctx = createContext<DndApi | null>(null);

export function DndProvider({
  canDrop,
  onDrop,
  onDropRefused,
  children,
}: {
  canDrop: (d: Dragging, z: Zone) => boolean;
  onDrop: (d: Dragging, z: Zone) => void;
  /** A drag ended without landing anywhere valid – a chance to tell the player why. */
  onDropRefused?: (d: Dragging) => void;
  children: ReactNode;
}) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const landed = useRef(false);
  const api: DndApi = {
    dragging,
    start: (d) => {
      landed.current = false;
      setDragging(d);
    },
    end: () => {
      if (dragging && !landed.current) onDropRefused?.(dragging);
      landed.current = false;
      setDragging(null);
    },
    canDrop: (z) => !!dragging && canDrop(dragging, z),
    drop: (z) => {
      if (dragging && canDrop(dragging, z)) {
        landed.current = true;
        onDrop(dragging, z);
      }
      setDragging(null);
    },
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useDnd(): DndApi | null {
  return useContext(Ctx);
}

/** Spread onto an element to make it a drop target. Adds `dz-ok` / `dz-no` / `dz-over` classes while dragging. */
export function useDropZone(zone: Zone | null) {
  const dnd = useDnd();
  const [over, setOver] = useState(false);
  if (!dnd || !zone || !dnd.dragging) return { className: "", props: {} as Record<string, never> };
  const ok = dnd.canDrop(zone);
  const props = {
    onDragOver: (e: DragEvent) => {
      if (ok) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }
    },
    onDragEnter: () => ok && setOver(true),
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      dnd.drop(zone);
    },
  };
  return { className: `dz ${ok ? "dz-ok" : "dz-no"} ${over ? "dz-over" : ""}`, props };
}

/** Props that make an element a drag source. */
export function useDragSource(d: Dragging | null) {
  const dnd = useDnd();
  if (!dnd || !d) return {};
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData("text/plain", d.cardId);
      e.dataTransfer.effectAllowed = "move";
      // Let the browser take its drag image before we re-render with highlighted zones.
      window.setTimeout(() => dnd.start(d), 0);
    },
    onDragEnd: () => dnd.end(),
  };
}
