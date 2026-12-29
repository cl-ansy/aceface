/** In CSS pixels from the screen's top left corner. */
export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

export type ScreenPoint = { readonly x: number; readonly y: number };

/** The corners of something solid on the screen, which covers all that's between them. */
export type Outline = ReadonlyArray<ScreenPoint>;

export type LabelledTable = {
  readonly name: string;
  /** How far it is from the camera. */
  readonly distance: number;
  /** The middle of the foot of a label over it. */
  readonly over: ScreenPoint;
  /** The height of its felt, which a label in the column is level with. */
  readonly feltY: number;
  /** Halfway from its top to the floor, which a label just beside it is level with. */
  readonly middleY: number;
  /** The box round its top. */
  readonly top: Box;
  /** The table down to the floor, and each of its stools. */
  readonly outlines: ReadonlyArray<Outline>;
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
/** Room for the notch between a table and a label beside it. */
const BESIDE_GAP = 16;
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

function isApart(
  a: Outline,
  b: Outline,
  alongX: number,
  alongY: number,
): boolean {
  const along = ({ x, y }: ScreenPoint) => x * alongX + y * alongY;
  const ofA = a.map(along);
  const ofB = b.map(along);
  return (
    Math.max(...ofA) <= Math.min(...ofB) || Math.max(...ofB) <= Math.min(...ofA)
  );
}

/** Two outlines are clear of each other when a line fits between them, and one along an edge of either is enough to try. */
export function isCovering(box: Box, outline: Outline): boolean {
  const corners = [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ];
  return !(
    isApart(corners, outline, 1, 0) ||
    isApart(corners, outline, 0, 1) ||
    outline.some((from, index) =>
      outline
        .slice(index + 1)
        .some((to) => isApart(corners, outline, to.y - from.y, from.x - to.x)),
    )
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

function offLevel({ feltY, middleY }: LabelledTable, y: number): number {
  return Math.min(Math.abs(feltY - y), Math.abs(middleY - y));
}

/** Whether a label at a table's right is so far up or down that it looks level with another one. */
function isOffLevel(
  { table, place }: Label,
  tables: ReadonlyArray<LabelledTable>,
): boolean {
  const y = place.top + place.notch;
  const off = offLevel(table, y);
  return (
    place.notchSide === "left" &&
    off > LEVEL_PX &&
    tables.some((other) => other !== table && offLevel(other, y) < off)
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

function isAllowed(
  label: Label,
  tables: ReadonlyArray<LabelledTable>,
  others: ReadonlyArray<Box>,
  free: Box,
): boolean {
  const box = boxOf(label);
  return (
    isInside(box, free) &&
    !isOffLevel(label, tables) &&
    !others.some((other) => isTouching(box, other)) &&
    !tables.some(
      (table) =>
        table.outlines.some((outline) => isCovering(box, outline)) ||
        (table !== label.table && isPointingAt(label, table)),
    )
  );
}

/**
 * Places the nearer tables' labels first, so they keep their places. Each gets
 * the first of its places that's in the free part of the screen, covers no
 * table and points at no other, or none.
 */
function placed(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
  placesOf: (
    table: LabelledTable,
    others: ReadonlyArray<Box>,
  ) => ReadonlyArray<LabelPlace>,
): ReadonlyArray<LabelPlace> {
  const done: Array<Label> = [];
  for (const table of tables.toSorted((a, b) => a.distance - b.distance)) {
    const others = done.map(boxOf);
    const label = placesOf(table, others)
      .map((place) => ({ table, place }))
      .find((it) => isAllowed(it, tables, others, free));
    if (label !== undefined) {
      done.push(label);
    }
  }
  return done.map(({ place }) => place);
}

/** How low a label can be over its table without covering its own stools behind it. */
function footOver(table: LabelledTable, left: number, free: Box): number {
  const bottom = Math.min(table.over.y, free.bottom);
  const box = {
    left,
    top: bottom - table.height,
    right: left + table.width,
    bottom,
  };
  return Math.min(
    bottom,
    ...table.outlines
      .filter((outline) => isCovering(box, outline))
      .flatMap((outline) => outline.map(({ y }) => y)),
  );
}

function placeOver(
  table: LabelledTable,
  others: ReadonlyArray<Box>,
  free: Box,
): LabelPlace {
  const { name, over, width } = table;
  const left = clamp(over.x - width / 2, free.left, free.right - width);
  const { top } = raised(table, left, footOver(table, left, free), others);
  return {
    name,
    left,
    top,
    notchSide: "bottom",
    notch: clamp(over.x - left, NOTCH_INSET, width - NOTCH_INSET),
  };
}

/** Just off the right end of its table, clear of the one behind it. */
function placeBeside({
  name,
  middleY,
  top: { right },
  height,
}: LabelledTable): LabelPlace {
  return {
    name,
    left: right + BESIDE_GAP,
    top: middleY - height / 2,
    notchSide: "left",
    notch: height / 2,
  };
}

function placeInColumn(
  { name, feltY, width, height }: LabelledTable,
  others: ReadonlyArray<Box>,
  free: Box,
): LabelPlace {
  const { left, top } = raised(
    { width, height },
    free.right - width,
    clamp(feltY + height / 2, free.top + height, free.bottom),
    others,
  );
  return {
    name,
    left,
    top,
    notchSide: "left",
    notch: clamp(feltY - top, NOTCH_INSET, height - NOTCH_INSET),
  };
}

/**
 * Where each table's label goes in the free part of the screen: over its table,
 * or just beside it when there it would cover another. On an upright screen,
 * with no room beside a table, they go in a column at the right edge when that
 * holds more of them. Labels that would touch go up, the nearer table's last.
 */
export function labelPlaces(
  tables: ReadonlyArray<LabelledTable>,
  free: Box,
): ReadonlyArray<LabelPlace> {
  const isUpright = free.bottom - free.top > free.right - free.left;
  const atTables = placed(tables, free, (table, others) => [
    placeOver(table, others, free),
    ...(isUpright ? [] : [placeBeside(table)]),
  ]);
  if (!isUpright) {
    return atTables;
  }
  const inColumn = placed(tables, free, (table, others) => [
    placeInColumn(table, others, free),
  ]);
  return inColumn.length > atTables.length ? inColumn : atTables;
}
