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

type Placed = { readonly table: LabelledTable; readonly box: Box };

/** Places the nearer tables' labels first, so they keep their places. */
function placed(
  tables: ReadonlyArray<LabelledTable>,
  footOf: (table: LabelledTable) => {
    readonly left: number;
    readonly bottom: number;
  },
): ReadonlyArray<Placed> {
  const done: Array<Placed> = [];
  for (const table of tables.toSorted((a, b) => a.distance - b.distance)) {
    const { left, bottom } = footOf(table);
    const others = done.map(({ box }) => box);
    done.push({ table, box: raised(table, left, bottom, others) });
  }
  return done;
}

function overTables(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
): ReadonlyArray<Placed> {
  return placed(tables, ({ over, width }) => ({
    left: clamp(over.x - width / 2, free.left, free.right - width),
    bottom: Math.min(over.y, free.bottom),
  }));
}

function besideTables(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
): ReadonlyArray<Placed> {
  return placed(tables, ({ besideY, width, height }) => ({
    left: free.right - width,
    bottom: clamp(besideY + height / 2, free.top + height, free.bottom),
  })).filter(({ box }) => box.top >= free.top);
}

/**
 * Where each table's label goes in the free part of the screen: over its table,
 * or in a column at the right edge on an upright screen, where a label over one
 * table would cover the next. Labels that would touch go up, the nearer
 * table's last, and with no room for that all of them go in the column. One
 * that has no room there is left out.
 */
export function labelPlaces(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
  isUpright: boolean,
): ReadonlyArray<LabelPlace> {
  if (!isUpright) {
    const over = overTables(tables, free);
    if (over.every(({ box }) => box.top >= free.top)) {
      return over.map(({ table, box }) => ({
        name: table.name,
        left: box.left,
        top: box.top,
        notchSide: "bottom",
        notch: clamp(
          table.over.x - box.left,
          NOTCH_INSET,
          table.width - NOTCH_INSET,
        ),
      }));
    }
  }
  return besideTables(tables, free).map(({ table, box }) => ({
    name: table.name,
    left: box.left,
    top: box.top,
    notchSide: "left",
    notch: clamp(
      table.besideY - box.top,
      NOTCH_INSET,
      table.height - NOTCH_INSET,
    ),
  }));
}
