import type { OutboxEntry } from "./outbox.ts";
import type { Sitting } from "./sittings.ts";

/** A sit whose buy-in may or may not have left the wallet. */
export type PendingSit<Seat extends number> = {
  readonly ref: string;
  readonly seat: Seat;
  readonly userId: string;
};

/** All a table has to remember, in one row, so every change to it is whole or not at all. */
export type TableRecord<State, Seat extends number> = {
  /** Tells this table from one of the same name in a preview, which shares its D1 database. */
  readonly instanceId: string;
  readonly state: State;
  readonly sittings: ReadonlyArray<Sitting<Seat>>;
  readonly pendingSit: PendingSit<Seat> | null;
  readonly outbox: ReadonlyArray<OutboxEntry>;
};

type TableRow = {
  readonly instance_id: string;
  readonly state: string;
  readonly sittings: string;
  readonly pending_sit: string;
  readonly outbox: string;
};

/** The table's name in storage, since an object reached by its id, as Data Studio can, isn't told its name. */
export function storedName(sql: SqlStorage): string | null {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS table_record (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       name TEXT NOT NULL,
       instance_id TEXT NOT NULL,
       state TEXT NOT NULL,
       sittings TEXT NOT NULL,
       pending_sit TEXT NOT NULL,
       outbox TEXT NOT NULL
     ) STRICT`,
  );
  const [row] = sql
    .exec<{ name: string }>("SELECT name FROM table_record")
    .toArray();
  return row?.name ?? null;
}

export function readRecord<State, Seat extends number>(
  sql: SqlStorage,
): TableRecord<State, Seat> | null {
  const [row] = sql
    .exec<TableRow>(
      "SELECT instance_id, state, sittings, pending_sit, outbox FROM table_record",
    )
    .toArray();
  if (row === undefined) {
    return null;
  }
  return {
    instanceId: row.instance_id,
    state: parseStored(row.state),
    sittings: parseStored(row.sittings),
    pendingSit: parseStored(row.pending_sit),
    outbox: parseStored(row.outbox),
  };
}

export function insertRecord<State, Seat extends number>(
  sql: SqlStorage,
  name: string,
  record: TableRecord<State, Seat>,
): void {
  sql.exec(
    `INSERT INTO table_record
       (id, name, instance_id, state, sittings, pending_sit, outbox)
     VALUES (1, ?, ?, ?, ?, ?, ?)`,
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
     SET state = ?, sittings = ?, pending_sit = ?, outbox = ?`,
    ...columns(record),
  );
}

function columns<State, Seat extends number>(
  record: TableRecord<State, Seat>,
): ReadonlyArray<string> {
  return [record.state, record.sittings, record.pendingSit, record.outbox].map(
    (value) => JSON.stringify(value),
  );
}

function parseStored<Value>(json: string): Value {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only this file writes it
  return JSON.parse(json) as Value;
}
