import type { TableStanding } from "../../apiContract.ts";
import type { OutboxItem } from "./outboxItems.ts";
import type { TableSession } from "./tableSessions.ts";
import type {
  StoredOutboxItem,
  StoredPendingSit,
  StoredTableSession,
} from "./storedColumns.ts";
import type { TableLog } from "./tableLog.ts";

/** A sit whose buy-in may or may not have left the wallet. */
export type PendingSit<Seat extends number> = {
  readonly ref: string;
  readonly seat: Seat;
  readonly userId: string;
};

/** All a table has to remember, in one row, so every change to it is whole or not at all. */
export type TableRecord<State, Seat extends number> = {
  /** Tells this table from one of the same name in a preview, which shares its database. */
  readonly instanceId: string;
  readonly state: State;
  readonly tableSessions: ReadonlyArray<TableSession<Seat>>;
  readonly pendingSit: PendingSit<Seat> | null;
  readonly outbox: ReadonlyArray<OutboxItem>;
  /** When the last socket went, or null while there's one. A table that's kept for good never sets it. */
  readonly vacatedAt: number | null;
  /** The seats taken that Postgres is known to have, or null when it isn't known, as while a write is on its way. */
  readonly reportedSeats: number | null;
  readonly standing: TableStanding;
};

/** What each part of an open table works with. It says which columns the part may store. */
export type TableCore<
  State,
  Seat extends number,
  Saved extends keyof TableRecord<State, Seat>,
> = TableLog & {
  readonly name: string;
  /** `save` replaces the record, so ask again after every await, and never keep it. */
  readonly currentRecord: () => TableRecord<State, Seat>;
  /** Stores the change with the alarm it needs. Throws once the table is removed. */
  readonly save: (
    changes: Partial<Pick<TableRecord<State, Seat>, Saved>>,
  ) => void;
  /** Whether the table's storage is gone, or going. */
  readonly isRemoved: () => boolean;
};

type TableRow = {
  readonly instance_id: string;
  readonly state: string;
  readonly table_sessions: string;
  readonly pending_sit: string;
  readonly outbox: string;
  readonly vacated_at: number | null;
  readonly reported_seats: number | null;
  /** Null for an open table. */
  readonly standing: TableStanding | null;
};

/** Both reads start with this, since a deleted table's object can be asked for it again. */
function createIfMissing(sql: SqlStorage): void {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS table_record (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       name TEXT NOT NULL,
       instance_id TEXT NOT NULL,
       state TEXT NOT NULL,
       table_sessions TEXT NOT NULL,
       pending_sit TEXT NOT NULL,
       outbox TEXT NOT NULL,
       vacated_at INTEGER,
       reported_seats INTEGER,
       standing TEXT
     ) STRICT`,
  );
  // Tables stored under its old name.
  if (hasColumn(sql, "sittings")) {
    sql.exec(
      "ALTER TABLE table_record RENAME COLUMN sittings TO table_sessions",
    );
  }
  // Tables stored before they were columns.
  for (const [column, type] of [
    ["vacated_at", "INTEGER"],
    ["reported_seats", "INTEGER"],
    ["standing", "TEXT"],
  ] as const) {
    if (!hasColumn(sql, column)) {
      sql.exec(`ALTER TABLE table_record ADD COLUMN ${column} ${type}`);
    }
  }
}

function hasColumn(sql: SqlStorage, column: string): boolean {
  const found = sql.exec(
    "SELECT 1 FROM pragma_table_info('table_record') WHERE name = ?",
    column,
  );
  return found.toArray().length > 0;
}

/** The table's name in storage, since an object reached by its id, as Data Studio can, isn't told its name. */
export function storedName(sql: SqlStorage): string | null {
  createIfMissing(sql);
  const [row] = sql
    .exec<{ name: string }>("SELECT name FROM table_record")
    .toArray();
  return row?.name ?? null;
}

export function readRecord<State, Seat extends number>(
  sql: SqlStorage,
): TableRecord<State, Seat> | null {
  createIfMissing(sql);
  const [row] = sql
    .exec<TableRow>(
      "SELECT instance_id, state, table_sessions, pending_sit, outbox, vacated_at, reported_seats, standing FROM table_record",
    )
    .toArray();
  if (row === undefined) {
    return null;
  }
  return {
    instanceId: row.instance_id,
    state: parseStored(row.state),
    tableSessions: parseStored<ReadonlyArray<StoredTableSession<Seat>>>(
      row.table_sessions,
    ),
    pendingSit: parseStored<StoredPendingSit<Seat> | null>(row.pending_sit),
    outbox: parseStored<ReadonlyArray<StoredOutboxItem>>(row.outbox).map(
      outboxItemFrom,
    ),
    vacatedAt: row.vacated_at,
    reportedSeats: row.reported_seats,
    standing: row.standing ?? "open",
  };
}

export function insertRecord<State, Seat extends number>(
  sql: SqlStorage,
  name: string,
  record: TableRecord<State, Seat>,
): void {
  sql.exec(
    `INSERT INTO table_record
       (id, name, instance_id, state, table_sessions, pending_sit, outbox, vacated_at, reported_seats, standing)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    name,
    record.instanceId,
    ...columns(record),
  );
}

export function updateRecord<State, Seat extends number>(
  sql: SqlStorage,
  record: TableRecord<State, Seat>,
): void {
  sql.exec(
    `UPDATE table_record
     SET state = ?, table_sessions = ?, pending_sit = ?, outbox = ?, vacated_at = ?, reported_seats = ?, standing = ?`,
    ...columns(record),
  );
}

function columns<State, Seat extends number>(
  record: TableRecord<State, Seat>,
): ReadonlyArray<string | number | null> {
  return [
    ...[
      record.state,
      record.tableSessions,
      record.pendingSit,
      record.outbox,
    ].map((value) => JSON.stringify(value)),
    record.vacatedAt,
    record.reportedSeats,
    record.standing === "open" ? null : record.standing,
  ];
}

function outboxItemFrom({ entry, ...sending }: StoredOutboxItem): OutboxItem {
  return {
    ...sending,
    entry:
      entry.kind === "round"
        ? { ...entry, players: entry.players.map(withTableSessionId) }
        : withTableSessionId(entry),
  };
}

/** Until table sessions had a table of their own, an entry had its session's id as `sittingRef`. */
function withTableSessionId<
  Stored extends {
    readonly sittingRef?: string;
    readonly tableSessionId?: string;
  },
>({ sittingRef, ...stored }: Stored) {
  return sittingRef === undefined
    ? stored
    : { ...stored, tableSessionId: sittingRef };
}

function parseStored<Value>(json: string): Value {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only this file writes it
  return JSON.parse(json) as Value;
}
