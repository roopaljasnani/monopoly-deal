/**
 * Card illustrations live as plain SVG files in `src/assets/card-art/`. To restyle a card, replace
 * (or edit) the file with the same name – no code changes needed. Names map 1:1 to the keys below.
 */
const modules = import.meta.glob("../../assets/card-art/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const byName: Record<string, string> = {};
const nameOf = (path: string) =>
  path
    .split("/")
    .pop()!
    .replace(/\.(svg|png|jpe?g|webp)$/, "");
for (const [path, url] of Object.entries(modules)) byName[nameOf(path)] = url;

export type ArtName =
  | "sly-deal"
  | "forced-deal"
  | "debt-collector"
  | "birthday"
  | "deal-breaker"
  | "just-say-no"
  | "double-rent"
  | "house"
  | "hotel"
  | "pass-go"
  | "money-stack"
  | "wild-dealer"
  | "dealer"
  | "train"
  | "bulb"
  | "tap";

export function artUrl(name: ArtName): string {
  return byName[name] ?? "";
}
