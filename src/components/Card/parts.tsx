import type { CSSProperties, ReactNode } from "react";

export function MoneyGlyph({ color = "currentColor" }: { color?: string }) {
  return (
    <svg className="dc-mg" viewBox="0 0 22 14" fill="none" aria-hidden>
      <path
        d="M3 12.5V2.5l4.2 5.2 4.2-5.2v10M14.5 12.5V2.5"
        stroke={color}
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M.5 5.6h20M.5 8.8h20" stroke={color} strokeWidth="1.1" />
    </svg>
  );
}

interface AtProps {
  x: number;
  y: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}
/** Absolutely positioned (centre-anchored) element, in card-width units. */
export function At({ x, y, className = "", style, children }: AtProps) {
  return (
    <div className={`dc-at ${className}`} style={{ left: `${x}cqw`, top: `${y}cqw`, ...style }}>
      {children}
    </div>
  );
}
/** Left-anchored, vertically centred. */
export function AtL({ x, y, className = "", children }: Omit<AtProps, "style">) {
  return (
    <div className={`dc-atl ${className}`} style={{ left: `${x}cqw`, top: `${y}cqw` }}>
      {children}
    </div>
  );
}

export function BadgeP({ value, x = 20, y = 36.5 }: { value: number; x?: number; y?: number }) {
  return (
    <div className="dc-badge dc-p" style={{ left: `${x - 8.25}cqw`, top: `${y - 8.25}cqw` }}>
      <MoneyGlyph />
      <b>{value}</b>
    </div>
  );
}
export function BadgeA({ value }: { value: number }) {
  return (
    <div className="dc-badge dc-a">
      <MoneyGlyph />
      <b>{value}</b>
    </div>
  );
}

/** Stacked-card icon: 1..n cards fanned out; motion ticks when the set is complete. */
export function StackIcon({
  n,
  color,
  complete,
  numColor,
}: {
  n: number;
  color: string;
  complete: boolean;
  numColor: string;
}) {
  const cards = [];
  for (let i = n - 1; i >= 0; i--) {
    const x = 16 + -4.2 * i;
    const y = 6 + 1.4 * i;
    cards.push(
      <g key={i} transform={`translate(${x} ${y})`}>
        <rect width="25" height="31" rx="2.6" fill="#f3f1ea" stroke="#3a2f28" strokeWidth="1.6" />
        <path d="M1 8.6V4.8A3.8 3.8 0 0 1 4.8 1h15.4A3.8 3.8 0 0 1 24 4.8v3.8Z" fill={color} />
        <path d="M1 8.6h23" stroke="#3a2f28" strokeWidth="1.1" />
        {i === 0 && (
          <text
            x="12.5"
            y="26"
            fontSize="15.5"
            fontWeight="800"
            textAnchor="middle"
            fill={numColor}
            fontFamily="Montserrat, sans-serif"
          >
            {n}
          </text>
        )}
      </g>,
    );
  }
  return (
    <svg viewBox="-8 0 58 44" aria-hidden>
      {cards}
      {complete && n >= 2 && (
        <g stroke="#3a2f28" strokeWidth="1.3" strokeLinecap="round" fill="none">
          <path d="M44 10l4-3M45 20h5M44 30l4 3" />
          <path d={`M${n >= 3 ? 2 : 6} 12l-4-3M${n >= 3 ? 1 : 5} 22h-5`} />
        </g>
      )}
    </svg>
  );
}
