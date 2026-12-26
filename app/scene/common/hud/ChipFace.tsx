import type { ChipDenomination } from "@/lib/chips";

const THOUSAND = 1000;

/** A chip's label: 1,000 and up as 1K, 5K and 10K, since "10,000" doesn't fit a chip. */
export function chipLabel(credits: ChipDenomination): string {
  return credits >= THOUSAND ? `${credits / THOUSAND}K` : String(credits);
}

/** A chip from above: its body color round a badge with its value. */
export function ChipFace({
  credits,
  bodyColor,
  spotColor,
  outlineColor,
}: {
  credits: ChipDenomination;
  bodyColor: string;
  /** The edge spots and the ring round the badge. */
  spotColor: string;
  /** For a body as dark as the bar. */
  outlineColor?: string;
}) {
  const label = chipLabel(credits);
  return (
    <svg aria-hidden viewBox="-28 -28 56 56" className="size-full">
      <circle r="28" fill={bodyColor} />
      <circle
        r="24"
        fill="none"
        stroke={spotColor}
        strokeWidth="8"
        strokeDasharray="9.55 15.58"
        transform="rotate(-11)"
      />
      <circle
        r="17.6"
        fill="none"
        stroke={spotColor}
        strokeWidth="1.6"
        strokeDasharray="3.69 2.46"
      />
      <circle r="15.4" fill="var(--color-chip-badge)" />
      {outlineColor !== undefined && (
        <circle r="27.4" fill="none" stroke={outlineColor} />
      )}
      <text
        className="caps"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={label.length > 2 ? 17 : 20}
        fill="var(--color-chip-ink)"
      >
        {label}
      </text>
    </svg>
  );
}
