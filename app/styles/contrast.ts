// WCAG 2.2 relative luminance and contrast ratio:
// https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const LINEAR_THRESHOLD = 0.04045;
const LUMINANCE_OFFSET = 0.05;

/** Body text and small UI text. */
export const BODY_TEXT_RATIO = 4.5;
/** Large text, the logo, and focus rings against what's around them. */
export const NON_TEXT_RATIO = 3;

export type ContrastPair = {
  /** The theme variable drawn on top, without its `--theme-` prefix. */
  readonly foreground: string;
  readonly background: string;
  readonly minimum: number;
};

const ACTIONS = ["hit", "stand", "double", "split", "surrender"] as const;

/** Every pairing the components draw, with the ratio each must reach in every theme. */
export const CONTRAST_PAIRS: ReadonlyArray<ContrastPair> = [
  { foreground: "text", background: "surface", minimum: BODY_TEXT_RATIO },
  {
    foreground: "text",
    background: "surface-raised",
    minimum: BODY_TEXT_RATIO,
  },
  { foreground: "text-muted", background: "surface", minimum: BODY_TEXT_RATIO },
  {
    foreground: "text-muted",
    background: "surface-raised",
    minimum: BODY_TEXT_RATIO,
  },
  {
    foreground: "accent-text",
    background: "accent",
    minimum: BODY_TEXT_RATIO,
  },
  {
    foreground: "positive-text",
    background: "positive",
    minimum: BODY_TEXT_RATIO,
  },
  {
    foreground: "negative-text",
    background: "negative",
    minimum: BODY_TEXT_RATIO,
  },
  ...ACTIONS.map((action) => ({
    foreground: `action-${action}-text`,
    background: `action-${action}`,
    minimum: BODY_TEXT_RATIO,
  })),
  { foreground: "focus", background: "surface", minimum: NON_TEXT_RATIO },
  { foreground: "logo", background: "surface", minimum: NON_TEXT_RATIO },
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

function relativeLuminance(hex: string): number {
  if (!HEX_COLOR.test(hex)) {
    throw new Error(`Not a six-digit hex color: ${hex}`);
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
