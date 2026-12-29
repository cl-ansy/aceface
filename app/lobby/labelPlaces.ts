/** In CSS pixels from the screen's top left corner. */
export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

export type LabelledTable = {
  readonly name: string;
  /** How far it is from the camera. */
  readonly distance: number;
  /** The middle of the foot of a label over it. */
  readonly over: { readonly x: number; readonly y: number };
  /** The height of a label beside it. */
  readonly besideY: number;
  /** What its top covers of the screen. */
  readonly top: Box;
  readonly width: number;
  readonly height: number;
};

export type LabelPlace = {
  readonly name: string;
  readonly left: number;
  readonly top: number;
  /** Which of its edges has the notch toward its table. */
  readonly notchSide: "bottom" | "left";
  /** How far along that edge the notch is. */
  readonly notch: number;
};

const GAP = 8;
/** Half the notch and a little more, which keeps it off a corner. */
const NOTCH_INSET = 12;
/** How far off its table's height the notch of a label beside it still looks level. */
const LEVEL_PX = 20;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function isTouching(a: Box, b: Box): boolean {
  return (
    a.left < b.right + GAP &&
    b.left < a.right + GAP &&
    a.top < b.bottom + GAP &&
    b.top < a.bottom + GAP
  );
}

/** A label's box with its foot at `bottom`, or as far up as it has to go to touch no other. */
function raised(
  size: Pick<LabelledTable, "width" | "height">,
  left: number,
  bottom: number,
  others: ReadonlyArray<Box>,
): Box {
  const box = {
    left,
    top: bottom - size.height,
    right: left + size.width,
    bottom,
  };
  const inTheWay = others.find((other) => isTouching(box, other));
  return inTheWay === undefined
    ? box
    : raised(size, left, inTheWay.top - GAP, others);
}

type Label = { readonly table: LabelledTable; readonly place: LabelPlace };

function boxOf({ table, place: { left, top } }: Label): Box {
  return { left, top, right: left + table.width, bottom: top + table.height };
}

function isCovering(a: Box, b: Box): boolean {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

function isInside(box: Box, free: Box): boolean {
  return (
    box.left >= free.left &&
    box.right <= free.right &&
    box.top >= free.top &&
    box.bottom <= free.bottom
  );
}

/** Whether a label beside its table has gone too far up to be level with it. */
function isOffLevel({ table, place }: Label): boolean {
  return (
    place.notchSide === "left" &&
    Math.abs(table.besideY - (place.top + place.notch)) > LEVEL_PX
  );
}

/** Whether another table is between a label's notch and its own table. */
function isPointingAt(label: Label, { top: other }: LabelledTable): boolean {
  const { table, place } = label;
  const box = boxOf(label);
  if (place.notchSide === "bottom") {
    const x = place.left + place.notch;
    return (
      other.left < x &&
      x < other.right &&
      other.top >= box.bottom &&
      other.top < table.top.top
    );
  }
  const y = place.top + place.notch;
  return other.top < y && y < other.bottom && other.right > table.top.right;
}

/**
 * Places the nearer tables' labels first, so they keep their places. One that
 * would leave the free part of the screen, cover a table or point at another
 * is left out.
 */
function placed(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
  labelOf: (table: LabelledTable, others: ReadonlyArray<Box>) => LabelPlace,
): ReadonlyArray<LabelPlace> {
  const done: Array<Label> = [];
  for (const table of tables.toSorted((a, b) => a.distance - b.distance)) {
    const label = { table, place: labelOf(table, done.map(boxOf)) };
    const box = boxOf(label);
    if (
      isInside(box, free) &&
      !isOffLevel(label) &&
      !tables.some(
        (other) =>
          isCovering(box, other.top) ||
          (other !== table && isPointingAt(label, other)),
      )
    ) {
      done.push(label);
    }
  }
  return done.map(({ place }) => place);
}

function overTables(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
): ReadonlyArray<LabelPlace> {
  return placed(tables, free, (table, others) => {
    const { name, over, width } = table;
    const { left, top } = raised(
      table,
      clamp(over.x - width / 2, free.left, free.right - width),
      Math.min(over.y, free.bottom),
      others,
    );
    return {
      name,
      left,
      top,
      notchSide: "bottom",
      notch: clamp(over.x - left, NOTCH_INSET, width - NOTCH_INSET),
    };
  });
}

function besideTables(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
): ReadonlyArray<LabelPlace> {
  return placed(tables, free, (table, others) => {
    const { name, besideY, width, height } = table;
    const { left, top } = raised(
      table,
      free.right - width,
      clamp(besideY + height / 2, free.top + height, free.bottom),
      others,
    );
    return {
      name,
      left,
      top,
      notchSide: "left",
      notch: clamp(besideY - top, NOTCH_INSET, height - NOTCH_INSET),
    };
  });
}

/**
 * Where each table's label goes in the free part of the screen: over its table,
 * or in a column at the right edge when that has room for more of them, as on
 * an upright screen, where a label over one table covers the one behind it.
 * Labels that would touch go up, the nearer table's last.
 */
export function labelPlaces(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
): ReadonlyArray<LabelPlace> {
  const over = overTables(tables, free);
  const beside = besideTables(tables, free);
  return beside.length > over.length ? beside : over;
}
