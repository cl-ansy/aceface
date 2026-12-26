import { KEY_VARIANTS } from "@/styles/keyVariants";

// WCAG 2.2 relative luminance and contrast ratio:
// https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SHORT_HEX_COLOR = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const LINEAR_THRESHOLD = 0.04045;
const LUMINANCE_OFFSET = 0.05;

/** Body text and small UI text. */
export const BODY_TEXT_RATIO = 4.5;
/** Large text, the wordmark, and rings and borders against what's around them. */
export const NON_TEXT_RATIO = 3;

export type ContrastPair = {
  /** The color drawn on top, without its `--color-` prefix. */
  readonly foreground: string;
  readonly background: string;
  readonly minimum: number;
};

/**
 * The keys whose color the strategy chart draws its ring on. No cell has
 * main's. Round a button the ring is outside the key, on the surface.
 */
const HINTED_KEYS = KEY_VARIANTS.filter((key) => key !== "main");

function pair(
  foreground: string,
  background: string,
  minimum: number,
): ContrastPair {
  return { foreground, background, minimum };
}

/** Every pairing the components draw, with the ratio each must reach. */
export const CONTRAST_PAIRS: ReadonlyArray<ContrastPair> = [
  pair("text", "surface", BODY_TEXT_RATIO),
  pair("text", "surface-raised", BODY_TEXT_RATIO),
  pair("text-muted", "surface", BODY_TEXT_RATIO),
  pair("text-muted", "surface-raised", BODY_TEXT_RATIO),
  pair("accent", "surface", BODY_TEXT_RATIO),
  pair("accent-text", "accent", BODY_TEXT_RATIO),
  pair("error", "surface", BODY_TEXT_RATIO),
  pair("error", "surface-raised", BODY_TEXT_RATIO),
  pair("loss-text", "loss", BODY_TEXT_RATIO),
  pair("chip-ink", "chip-badge", BODY_TEXT_RATIO),
  // Roulette's recent numbers, on red, black and green.
  pair("text", "chip-5", BODY_TEXT_RATIO),
  pair("text", "chip-100", BODY_TEXT_RATIO),
  pair("text", "chip-25", BODY_TEXT_RATIO),
  ...KEY_VARIANTS.map((key) =>
    pair(`key-${key}-text`, `key-${key}`, BODY_TEXT_RATIO),
  ),
  // Focus on a key is a ring of text inside its face.
  ...KEY_VARIANTS.map((key) => pair("text", `key-${key}`, NON_TEXT_RATIO)),
  ...HINTED_KEYS.map((key) => pair("hint", `key-${key}`, NON_TEXT_RATIO)),
  pair("hint", "surface", NON_TEXT_RATIO),
  pair("edge", "surface", NON_TEXT_RATIO),
  pair("edge", "surface-raised", NON_TEXT_RATIO),
];

function channelLuminance(byte: number): number {
  const value = byte / 255;
  return value <= LINEAR_THRESHOLD
    ? value / 12.92
    : ((value + 0.055) / 1.055) ** 2.4;
}

function channel(hex: string, start: number): number {
  return channelLuminance(Number.parseInt(hex.slice(start, start + 2), 16));
}

function relativeLuminance(color: string): number {
  const hex = color.replace(SHORT_HEX_COLOR, "#$1$1$2$2$3$3");
  if (!HEX_COLOR.test(hex)) {
    throw new Error(`Not a three- or six-digit hex color: ${color}`);
  }
  return (
    0.2126 * channel(hex, 1) +
    0.7152 * channel(hex, 3) +
    0.0722 * channel(hex, 5)
  );
}

/** From 1 (the same color) to 21 (black on white), whichever color is lighter. */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (
    (Math.max(a, b) + LUMINANCE_OFFSET) / (Math.min(a, b) + LUMINANCE_OFFSET)
  );
}
