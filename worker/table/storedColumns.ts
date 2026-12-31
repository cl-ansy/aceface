// What's already in the table's stored columns, written out by hand so a
// change to `TableRecord` that wouldn't load it fails the typecheck. These
// types only grow, and are never edited to fit a rename.

export type StoredTableSession<Seat extends number> = {
  readonly ref: string;
  readonly seat: Seat;
  readonly userId: string;
  readonly status: "seated" | "settling" | "owed";
  readonly owedCents: number;
  readonly markerKeys: ReadonlyArray<string>;
};

export type StoredPendingSit<Seat extends number> = {
  readonly ref: string;
  readonly seat: Seat;
  readonly userId: string;
};

type StoredMoneyEntry = {
  readonly kind: "marker" | "earlyCashOut" | "cashOut";
  readonly userId: string;
  readonly tableId: string;
  readonly ref: string;
  readonly balanceChangeCents: number;
  readonly debtChangeCents: number;
  readonly sittingRef?: string;
  readonly tableSessionId?: string;
};

type StoredRoundEntry = {
  readonly kind: "round";
  readonly ref: string;
  readonly tableId: string;
  readonly endedAtSeconds: number;
  readonly summary: unknown;
  readonly players: ReadonlyArray<{
    readonly seat: number;
    readonly userId: string;
    readonly netCents: number;
    readonly sittingRef?: string;
    readonly tableSessionId?: string;
    readonly wageredCents?: number;
  }>;
  readonly outcome?: string;
  readonly hands?: ReadonlyArray<unknown>;
  readonly shoe?: {
    readonly cardsLeft: number;
    readonly hiLoCount: number;
  } | null;
};

/** A round without its details. */
type StoredStrippedRoundEntry = {
  readonly kind: "round";
  readonly ref: string;
  readonly tableId: string;
  readonly endedAtSeconds: number;
  readonly players: ReadonlyArray<{
    readonly seat: number;
    readonly userId: string;
    readonly netCents: number;
    readonly sittingRef?: string;
    readonly tableSessionId?: string;
    readonly wageredCents?: number;
  }>;
  readonly outcome?: string;
  readonly shoe?: {
    readonly cardsLeft: number;
    readonly hiLoCount: number;
  } | null;
};

export type StoredOutboxItem = {
  readonly entry:
    StoredMoneyEntry | StoredRoundEntry | StoredStrippedRoundEntry;
  readonly attempts: number;
  readonly dueAt: number;
};
