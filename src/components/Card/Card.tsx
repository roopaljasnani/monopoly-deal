import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PROPERTY_GROUPS } from "../../game/cards/propertyGroups";
import type { Card as CardModel, PropertyColor } from "../../game/types/card.types";
import { artUrl, type ArtName } from "./art";
import {
  ACTION_STYLE,
  ACTION_TEXT,
  ACTION_TITLE,
  CARD_HEX,
  iconColor,
  LIGHT_TEXT,
  MONEY_STYLE,
  NUM_COLOR,
  splitName,
} from "./cardTheme";
import { At, AtL, BadgeA, BadgeP, MoneyGlyph, StackIcon } from "./parts";
import "./card.css";

interface CardProps {
  card: CardModel;
  /** Any CSS width. Cards scale fluidly from this one value. */
  width?: number | string;
  faceDown?: boolean;
  /** For wild cards on the table: show the colour currently assigned. */
  assignedColor?: PropertyColor;
  className?: string;
  style?: CSSProperties;
}

const CSSVars = (v: Record<string, string>): CSSProperties => v as CSSProperties;

/** One card face, drawn with scalable CSS/SVG only. Everything inside is sized in % of card width. */
const DESIGN_WIDTH = 320;

function CardView({ card, width, faceDown, assignedColor, className = "", style }: CardProps) {
  // A two-colour Wild is "used either way up": turn it so the colour it stands for is at the top.
  const flipped =
    !faceDown &&
    card.type === "property-wild" &&
    !card.anyColor &&
    !!assignedColor &&
    card.colors?.[0] !== assignedColor &&
    card.colors?.[1] === assignedColor;
  const w = typeof width === "number" ? `${width}px` : width;
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const px = el.offsetWidth; // layout width – unaffected by hover/rotate transforms on ancestors
      if (px > 0) setScale(px / DESIGN_WIDTH);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`dc-cw ${className}`}
      style={{ ...(w ? { width: w } : {}), ...style }}
      role="img"
      aria-label={faceDown || card.type === "hidden" ? "Face-down card" : describeCard(card)}
    >
      <div className="dc-scale" style={{ transform: `scale(${scale})` }}>
        {faceDown || card.type === "hidden" ? (
          <Back />
        ) : flipped ? (
          <div className="dc-flipwrap">
            <Face card={card} />
          </div>
        ) : (
          <Face card={card} />
        )}
      </div>
    </div>
  );
}

/** Skip redrawing a card face when a play elsewhere cloned the game but this card did not change. */
export const Card = memo(
  CardView,
  (a, b) =>
    a.card.id === b.card.id &&
    a.card.type === b.card.type &&
    a.card.name === b.card.name &&
    a.card.value === b.card.value &&
    a.card.actionType === b.card.actionType &&
    a.width === b.width &&
    !!a.faceDown === !!b.faceDown &&
    a.assignedColor === b.assignedColor &&
    (a.className ?? "") === (b.className ?? ""),
);

function describeCard(card: CardModel): string {
  if (card.type === "money") return `Money card, M${card.value}`;
  return `${card.name}, worth M${card.value}`;
}

function Face({ card }: { card: CardModel }) {
  switch (card.type) {
    case "money":
      return <MoneyFace value={card.value} />;
    case "property":
      return <PropertyFace card={card} />;
    case "property-wild":
      return card.anyColor ? <MultiWildFace /> : <WildFace card={card} />;
    case "rent":
      return <RentFace card={card} />;
    case "house":
      return <ActionFace kind="house" value={card.value} />;
    case "hotel":
      return <ActionFace kind="hotel" value={card.value} />;
    case "action":
      return <ActionFace kind={card.actionType ?? "pass-go"} value={card.value} />;
    default:
      return <Back />;
  }
}

/* ------------------------------ single-colour property ------------------------------ */

function PropertyFace({ card }: { card: CardModel }) {
  const color = card.colors?.[0] ?? "brown";
  const g = PROPERTY_GROUPS[color];
  const n = g.setSize;
  const y0 = n === 4 ? 57 : 61.5;
  const pt = n === 4 ? 16.5 : 19.3;
  const iw = n === 4 ? 24 : 28;
  const hasIcon = color === "railroad" || color === "utility";
  const icon: ArtName | null =
    color === "railroad" ? "train" : color === "utility" ? (card.name === "Water Works" ? "tap" : "bulb") : null;
  const lines = splitName(card.name);
  const rows: ReactNode[] = [];
  g.rent.forEach((r, i) => {
    const y = y0 + i * pt;
    const last = i === n - 1;
    rows.push(
      <div key={`i${i}`} className="dc-at dc-ic8" style={{ left: "35.8cqw", top: `${y}cqw`, width: `${iw}cqw` }}>
        <StackIcon n={i + 1} color={iconColor(color)} complete={last} numColor={NUM_COLOR[color]} />
      </div>,
      <AtL key={`a${i}`} x={61} y={y + 3}>
        <div className="dc-amtb">
          <MoneyGlyph color="#151515" />
          {r}
        </div>
      </AtL>,
    );
    if (last) {
      rows.push(
        <At key="cs" x={39.4} y={y + (n === 4 ? 12.2 : n === 3 ? 14.6 : 13.2)} className="dc-lb">
          Complete
          <br />
          set
        </At>,
      );
    }
  });
  return (
    <div className="dc-c dc-prop">
      <div className="dc-fr">
        <div
          className={`dc-hd ${hasIcon ? "dc-hasic" : ""} ${color === "utility" ? "dc-edge" : ""}`}
          style={{
            background: CARD_HEX[color],
            color: color === "utility" ? "#27401f" : LIGHT_TEXT[color] ? "#fff" : "#1d2b1d",
          }}
        >
          <div className="dc-nmt">
            {lines.map((l, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {l}
              </span>
            ))}
          </div>
          {icon && (
            <div className="dc-hi">
              <img src={artUrl(icon)} alt="" draggable={false} />
            </div>
          )}
        </div>
      </div>
      <At x={39.4} y={47.4} className="dc-lb">
        Properties
        <br />
        owned
      </At>
      <At x={68} y={47.4} className="dc-lb">
        Rent
      </At>
      {rows}
      <BadgeP value={card.value} />
    </div>
  );
}

/* ---------------------------------- dual wild ---------------------------------- */

function WildHalf({ color, value }: { color: PropertyColor; value: number }) {
  const g = PROPERTY_GROUPS[color];
  const n = g.setSize;
  const pt = n === 4 ? 9.8 : 12;
  const iw = n === 4 ? 15 : 20;
  const y0 = n === 4 ? 58.5 : 61.2;
  const rows: ReactNode[] = [];
  g.rent.forEach((r, i) => {
    const y = y0 + i * pt;
    const last = i === n - 1;
    rows.push(
      <div key={`i${i}`} className="dc-at dc-ic8" style={{ left: "19.6cqw", top: `${y}cqw`, width: `${iw}cqw` }}>
        <StackIcon n={i + 1} color={iconColor(color)} complete={last} numColor={NUM_COLOR[color]} />
      </div>,
      <AtL key={`a${i}`} x={31.2} y={y + 1.8}>
        <div className="dc-amtb">
          <MoneyGlyph color="#151515" />
          {r}
        </div>
      </AtL>,
    );
    if (last)
      rows.push(
        <At key="cs" x={22} y={y + (n === 4 ? 6.8 : 9.2)} className="dc-lb">
          Complete set
        </At>,
      );
  });
  return (
    <>
      <div className="dc-fclip">
        <div className="dc-whd" style={{ background: CARD_HEX[color], color: LIGHT_TEXT[color] ? "#fff" : "#1d2b1d" }}>
          <div className="dc-wt">Wild property</div>
          <div className="dc-ws">Choose one color</div>
        </div>
      </div>
      <At x={22} y={49.4} className="dc-lb">
        Properties
        <br />
        owned
      </At>
      <At x={37} y={49.4} className="dc-lb">
        Rent
      </At>
      {rows}
      <BadgeP value={value} />
    </>
  );
}

function WildFace({ card }: { card: CardModel }) {
  const [a, b] = card.colors ?? ["pink", "orange"];
  const A = CARD_HEX[a!];
  const B = CARD_HEX[b!];
  return (
    <div className="dc-c dc-wild">
      <div className="dc-fr" />
      <WildHalf color={a!} value={card.value} />
      <div className="dc-rot">
        <WildHalf color={b!} value={card.value} />
      </div>
      <div className="dc-arrow">
        <svg viewBox="0 0 30 233" preserveAspectRatio="none" aria-hidden>
          <g stroke="rgba(0,0,0,.4)" strokeWidth=".8" strokeLinejoin="round">
            <path d="M15 1 29 29H1Z" fill={B} />
            <rect x="4" y="27" width="10" height="179" fill={B} />
            <rect x="14" y="27" width="12" height="179" fill={A} />
            <path d="M15 232 1 204h28Z" fill={A} />
          </g>
        </svg>
      </div>
    </div>
  );
}

function MultiWildFace() {
  return (
    <div className="dc-c dc-wild dc-multi">
      <div className="dc-fr">
        <div className="dc-mbg" />
        <div className="dc-mrb" />
        <div className="dc-mw1">WILD</div>
        <div className="dc-mw2">PROPERTY</div>
        <div className="dc-mtx">Use this card as part of any set</div>
        <div className="dc-mic dc-i1" />
        <div className="dc-mic dc-i2" />
        <div className="dc-mas">
          <img src={artUrl("wild-dealer")} alt="" draggable={false} />
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- action-style cards ---------------------------------- */

function ActionShell({
  styleKey,
  value,
  circle,
  circleClass = "",
  desc,
  white,
  field,
}: {
  styleKey: string;
  value: number;
  circle: ReactNode;
  circleClass?: string;
  desc: ReactNode;
  white?: boolean;
  field?: string;
}) {
  const s = ACTION_STYLE[styleKey]!;
  const isWhite = white ?? s.white;
  return (
    <div
      className={`dc-c ${isWhite ? "dc-white-card" : ""}`}
      style={CSSVars({ "--edge": s.edge, "--ink": s.ink, "--circle": s.circle })}
    >
      <div
        className={`dc-fr ${isWhite ? "dc-iri" : ""}`}
        style={isWhite ? undefined : CSSVars({ "--field": field ?? s.field ?? "#fff" })}
      />
      <div className={`dc-circ ${circleClass}`}>{circle}</div>
      <BadgeA value={value} />
      <div className="dc-atag">Action</div>
      <div className="dc-dsc">{desc}</div>
    </div>
  );
}

const descNodes = (lines: string[]) => (
  <>{lines.map((l, i) => (i === 0 ? <span key={i}>{l}</span> : <u key={i}>{l}</u>))}</>
);

function ActionFace({ kind, value }: { kind: string; value: number }) {
  const s = ACTION_STYLE[kind]!;
  const title = ACTION_TITLE[kind] ?? kind;
  const lines = titleLines(kind, title);
  const long = Math.max(...lines.map((l) => l.length)) > 12;
  const desc = descNodes(ACTION_TEXT[kind] ?? []);
  if (kind === "pass-go") {
    return (
      <ActionShell
        styleKey={kind}
        value={value}
        desc={desc}
        circle={
          <>
            <div className="dc-nm" style={{ top: "12cqw", height: "20cqw", fontSize: "14cqw" }}>
              Pass
            </div>
            <div className="dc-ic" style={{ top: "32cqw", width: "42cqw" }}>
              <img src={artUrl("pass-go")} alt="" draggable={false} />
            </div>
          </>
        }
      />
    );
  }
  if (kind === "just-say-no") {
    return (
      <ActionShell
        styleKey={kind}
        value={value}
        desc={desc}
        circle={
          <>
            <div className="dc-nm" style={{ top: "9cqw", height: "21cqw", fontSize: "10.4cqw" }}>
              Just say
              <span
                style={{
                  display: "inline-block",
                  background: "#fff",
                  color: "#111",
                  border: ".45cqw solid #111",
                  padding: ".8cqw 3cqw",
                  marginTop: "1.4cqw",
                  fontSize: "11cqw",
                  lineHeight: 1,
                }}
              >
                NO
              </span>
            </div>
            <div className="dc-ic" style={{ top: "36cqw", width: "28cqw" }}>
              <img src={artUrl("just-say-no")} alt="" draggable={false} />
            </div>
          </>
        }
      />
    );
  }
  const big = kind === "house" || kind === "hotel" || kind === "double-rent";
  return (
    <ActionShell
      styleKey={kind}
      value={value}
      desc={desc}
      circleClass={s.titleTop ? "dc-tt" : ""}
      circle={
        <>
          <div className="dc-ic" style={big ? { top: "6cqw", width: "34cqw" } : undefined}>
            <img src={artUrl(kind as ArtName)} alt="" draggable={false} />
          </div>
          <div className={`dc-nm ${long ? "dc-sm" : ""}`}>
            {lines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>
        </>
      }
    />
  );
}

function titleLines(kind: string, title: string): string[] {
  if (kind === "double-rent") return ["Double", "the rent"];
  if (kind === "birthday") return ["It's your", "birthday"];
  const w = title.split(" ");
  return w.length === 2 ? w : [title];
}

/* ---------------------------------- rent ---------------------------------- */

function RentFace({ card }: { card: CardModel }) {
  const any = !!card.anyColor;
  const cols = card.colors ?? [];
  const label = any
    ? "Choose any color"
    : "Choose " + cols.map((c) => PROPERTY_GROUPS[c].label.toLowerCase()).join(" or ");
  const bandBorder = ".45cqw solid " + (any ? "#12365e" : "#333");
  const bandInner = any ? (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        height: "100%",
        background:
          "linear-gradient(90deg,#955436 0%,#e5202b 18%,#f7941d 34%,#fcd200 50%,#0fa84b 66%,#1f5fb5 84%,#8a4fc4 100%)",
        borderTop: bandBorder,
        borderBottom: bandBorder,
      }}
    />
  ) : (
    <>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: "50%",
          height: "100%",
          background: CARD_HEX[cols[0]!],
          borderTop: bandBorder,
          borderBottom: bandBorder,
        }}
      />
      <div
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          width: "50%",
          height: "100%",
          background: CARD_HEX[cols[1]!],
          borderTop: bandBorder,
          borderBottom: bandBorder,
        }}
      />
    </>
  );
  const key = any ? "rent-any" : "pass-go";
  return (
    <ActionShell
      styleKey={key}
      white={!any}
      value={card.value}
      desc={
        <span style={any ? undefined : { color: "#555" }}>
          {any
            ? "Choose any one player and collect rent from that player for each property you own in that color."
            : "Collect rent from each player for each property you own in that color."}
        </span>
      }
      circle={
        <>
          <div className="dc-nm" style={{ top: "5cqw", height: "15cqw", fontSize: "13cqw" }}>
            Rent
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: "26%", height: "36%" }}>{bandInner}</div>
          <div
            style={{ position: "absolute", left: "50%", top: "44%", transform: "translate(-50%,-50%)", width: "40%" }}
          >
            <img src={artUrl("money-stack")} alt="" style={{ width: "100%", display: "block" }} draggable={false} />
          </div>
          <div
            style={{
              position: "absolute",
              left: "14%",
              right: "14%",
              top: "70%",
              textAlign: "center",
              fontSize: "4.1cqw",
              fontWeight: 700,
              textTransform: "uppercase",
              lineHeight: 1.1,
            }}
          >
            {label}
          </div>
        </>
      }
    />
  );
}

/* ---------------------------------- money & back ---------------------------------- */

function MoneyFace({ value }: { value: number }) {
  const m = MONEY_STYLE[value] ?? MONEY_STYLE[1]!;
  return (
    <div
      className="dc-c dc-money"
      style={CSSVars({ "--edge": m.edge, "--ink": m.ink, "--t1": m.t1, "--t2": m.t2, "--wm": m.wm, "--hl": m.hl })}
    >
      <div className="dc-fr">
        <div className="dc-ghost" style={{ left: "1cqw", bottom: "-5cqw", fontSize: `${value === 10 ? 50 : 66}cqw` }}>
          {value}
        </div>
        <div className="dc-glyph">
          <MoneyGlyph />
        </div>
      </div>
      <div className="dc-circ2">
        <MoneyGlyph color={m.ink} />
        <div className={`dc-num ${value === 10 ? "dc-two" : ""}`}>{value}</div>
      </div>
      <div className="dc-lab">MONOPOLY</div>
      <BadgeA value={value} />
    </div>
  );
}

function Back() {
  return (
    <div className="dc-c dc-back">
      <div className="dc-band" />
      <div className="dc-plate">MONOPOLY</div>
      <div className="dc-word">DEAL</div>
      <div className="dc-sub">TRADE · CHARGE · WIN!</div>
    </div>
  );
}
