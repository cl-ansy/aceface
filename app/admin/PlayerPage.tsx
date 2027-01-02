import { Suspense, use, useState } from "react";
import type { ReactNode } from "react";
import { LuChevronLeft } from "react-icons/lu";

import type { CardName } from "@aceface/engine";
import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import { SPOTS } from "@aceface/engine/roulette";

import { PlayerSearch } from "@/admin/PlayerSearch";
import { LoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import { formatAmount, formatCredits, formatNet } from "@/lib/currency";
import { FAILED_TEXT } from "@/lib/failureText";
import { RESULT_LABELS } from "@/scene/blackjack/badges/handTones";
import { gameLabel } from "@/scene/common/panels/tableText";
import { spotName } from "@/scene/roulette/hud/spotText";
import { refusalIn, request } from "@/session/request";

import {
  ADMIN_PAGE_ROWS,
  ADMIN_PATH,
  ADMIN_PLAYER_PARAM,
  MAX_ADJUSTMENT_CENTS,
} from "../../apiContract.ts";
import type {
  AdminChangeRequest,
  AdminCredit,
  AdminFullRound,
  AdminPlayer,
  AdminRound,
  RouteError,
} from "../../apiContract.ts";

/** The ledger's `table` for what no table moved. */
const NO_TABLE = "wallet";

const GRANT_NAMES: ReadonlyMap<string, string> = new Map([
  ["signup", "Starting credits"],
  ["save-debt", "Debt cleared for saving the account"],
  ["save-top-up", "Top-up for saving the account"],
]);
const KIND_NAMES: ReadonlyMap<string, string> = new Map([
  ["marker", "Marker"],
  ["repayment", "Repayment"],
  ["bankruptcy", "Bankruptcy"],
  ["buyIn", "Sat down"],
  ["refund", "Buy-in given back"],
  ["earlyCashOut", "Left during a hand"],
  ["cashOut", "Left the table"],
  ["adjustment", "Changed by an admin"],
]);

const AMOUNT = /^-?\d+(\.\d{1,2})?$/;
const AMOUNT_TEXT = `Type an amount such as 50 or -7.50, up to ${formatAmount(MAX_ADJUSTMENT_CENTS)}.`;
const REFUSAL_TEXT: Readonly<Partial<Record<RouteError, string>>> = {
  atTable:
    "Their credits are at a table. Remove them from the seat, then try again once they’re back.",
  insufficientFunds: "They don’t have that many credits.",
  keyReused: "An earlier change went through. Reload the page to see it.",
};
/** For credits whose change may still be made, since a refresh would make a new key. */
const NO_CREDITS_ANSWER_TEXT =
  "No answer. Send the same amount again without refreshing the page, and it’s made only once.";
const SERVER_ERROR = 500;

// One for the page, which reloads once a change is made, so a try that got no
// answer is sent again with the same key and is made once.
const adjustmentKey = crypto.randomUUID();

const SUIT_SIGNS = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;

const playerId =
  new URLSearchParams(window.location.search).get(ADMIN_PLAYER_PARAM) ?? "";

// Once for the page, since refreshing it is a reload.
const pageRead = Promise.all([
  read<AdminPlayer | null>("player", { [ADMIN_PLAYER_PARAM]: playerId }),
  readCredits(),
  readRounds(),
]).catch(() => null);

async function read<Answer>(
  route: string,
  params: Readonly<Record<string, string>>,
): Promise<Answer> {
  const query = new URLSearchParams(params).toString();
  const response = await request(`${ADMIN_PATH}/api/${route}?${query}`, {});
  if (response?.ok !== true) {
    throw new Error(`The Worker didn't answer with the ${route}`);
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the Worker's own answer
  return (await response.json()) as Answer;
}

function readCredits(last?: AdminCredit): Promise<ReadonlyArray<AdminCredit>> {
  return read("credits", {
    [ADMIN_PLAYER_PARAM]: playerId,
    ...(last && { after: String(last.id) }),
  });
}

function readRounds(last?: AdminRound): Promise<ReadonlyArray<AdminRound>> {
  return read("rounds", {
    [ADMIN_PLAYER_PARAM]: playerId,
    ...(last && {
      before: last.endedAt,
      round: String(last.roundId),
      seat: String(last.seat),
    }),
  });
}

function timeText(at: string): string {
  return new Date(at).toLocaleString();
}

function creditName({
  kind,
  ref,
  table,
  balanceChangeCents,
}: AdminCredit): string {
  if (kind === "grant") {
    return GRANT_NAMES.get(ref) ?? "Grant";
  }
  if (kind === "marker" && balanceChangeCents === 0) {
    return "Marker, at a table";
  }
  const name = KIND_NAMES.get(kind) ?? kind;
  return table === NO_TABLE ? name : `${name}, ${table}`;
}

function cardsText(cards: ReadonlyArray<CardName>): string {
  return cards
    .map((card) => {
      const [suit, rank] = card;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a card's name starts with its suit
      const sign = SUIT_SIGNS[suit as keyof typeof SUIT_SIGNS];
      return `${rank === "T" ? "10" : rank}${sign}`;
    })
    .join(" ");
}

/** What a player bet at roulette, such as `5 on 17, 10 on Red`. */
function betsText(bets: Readonly<Record<string, number>>): string {
  return Object.entries(bets)
    .map(([id, cents]) => {
      const spot = SPOTS.find((each) => each.id === id);
      return `${formatAmount(cents)} on ${spot === undefined ? id : spotName(spot)}`;
    })
    .join(", ");
}

/** The pages of a list read so far, and the key for the next. */
function usePages<Row>(
  first: ReadonlyArray<Row>,
  readAfter: (last: Row) => Promise<ReadonlyArray<Row>>,
): { readonly rows: ReadonlyArray<Row>; readonly showMore: ReactNode } {
  const [pages, setPages] = useState([first]);
  const [status, setStatus] = useState<"ready" | "loading" | "failed">("ready");
  const lastPage = pages.at(-1) ?? [];
  const last = lastPage.at(-1);

  async function readNext(from: Row) {
    setStatus("loading");
    try {
      const page = await readAfter(from);
      setPages([...pages, page]);
      setStatus("ready");
    } catch {
      setStatus("failed");
    }
  }

  return {
    rows: pages.flat(),
    showMore: last !== undefined && lastPage.length === ADMIN_PAGE_ROWS && (
      <>
        {status === "failed" && (
          <p role="alert" className="text-error mt-2">
            {FAILED_TEXT}
          </p>
        )}
        <Button
          variant="side"
          size="side"
          className="mt-3"
          disabled={status === "loading"}
          onClick={() => void readNext(last)}
        >
          Show more
        </Button>
      </>
    ),
  };
}

/** What's typed in credits, in cents, or null when it isn't an amount to give or take. */
function adjustmentCents(typed: string): number | null {
  if (!AMOUNT.test(typed)) {
    return null;
  }
  const cents = Math.round(Number(typed) * CENTS_PER_CREDIT);
  return cents === 0 || Math.abs(cents) > MAX_ADJUSTMENT_CENTS ? null : cents;
}

function PlayerKeys({ player }: { player: AdminPlayer }) {
  const { id, name, email, isBanned, seatedAt } = player;
  const isGuest = email === null;
  const [isSending, setIsSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  /** Asks for a reason, which is the confirm too, and then makes the change. */
  async function change(
    question: string,
    changeFor: (reason: string) => AdminChangeRequest,
  ) {
    const reason = window.prompt(question)?.trim() ?? "";
    if (reason === "") {
      return;
    }
    setFailure(null);
    setIsSending(true);
    const asked = changeFor(reason);
    const response = await request(`${ADMIN_PATH}/api/changes`, {
      method: "POST",
      body: JSON.stringify(asked),
    });
    if (response?.ok === true) {
      location.reload();
      return;
    }
    if (
      asked.action === "adjustCredits" &&
      (response === null || response.status >= SERVER_ERROR)
    ) {
      setFailure(NO_CREDITS_ANSWER_TEXT);
    } else {
      const refusal = response === null ? null : await refusalIn(response);
      setFailure((refusal && REFUSAL_TEXT[refusal]) ?? FAILED_TEXT);
    }
    setIsSending(false);
  }

  function changeCredits() {
    const typed = window.prompt(
      `How many credits should ${name} get? Start with a minus to take them.`,
    );
    if (typed === null) {
      return;
    }
    const cents = adjustmentCents(typed.trim());
    if (cents === null) {
      setFailure(AMOUNT_TEXT);
      return;
    }
    void change(
      `Change ${name}’s balance by ${formatNet(cents)} credits? Why?`,
      (reason) => ({
        action: "adjustCredits",
        target: id,
        reason,
        cents,
        key: adjustmentKey,
      }),
    );
  }

  function removeFromSeat() {
    void change(
      `Remove ${name} from their seat at ${seatedAt.join(", ")}? A hand in play is paid once the round ends, and they can sit down again. Why?`,
      (reason) => ({ action: "removePlayer", target: id, reason }),
    );
  }

  function signOutEverywhere() {
    const after = isGuest
      ? "They’re a guest, so they can’t get back in and their credits are lost to them."
      : "They can sign in again.";
    void change(`Sign ${name} out everywhere? ${after} Why?`, (reason) => ({
      action: "signOutPlayer",
      target: id,
      reason,
    }));
  }

  function ban() {
    const after = isGuest
      ? " They’re a guest, so they can come back as a new one."
      : "";
    void change(
      `Ban ${name}? They lose any seat and can’t play, but keep their credits.${after} Why?`,
      (reason) => ({ action: "banPlayer", target: id, reason }),
    );
  }

  function unban() {
    void change(`Unban ${name}? They can play again. Why?`, (reason) => ({
      action: "unbanPlayer",
      target: id,
      reason,
    }));
  }

  const keys = [
    { label: "Change credits", onClick: changeCredits },
    ...(seatedAt.length > 0
      ? [{ label: "Remove from seat", onClick: removeFromSeat }]
      : []),
    { label: "Sign out everywhere", onClick: signOutEverywhere },
    isBanned
      ? { label: "Unban", onClick: unban }
      : { label: "Ban", onClick: ban },
  ];
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {keys.map(({ label, onClick }) => (
          <Button
            key={label}
            variant="side"
            size="side"
            disabled={isSending}
            onClick={onClick}
          >
            {label}
          </Button>
        ))}
      </div>
      {failure !== null && (
        <p role="alert" className="text-error mt-2">
          {failure}
        </p>
      )}
    </>
  );
}

function Player({ player }: { player: AdminPlayer }) {
  const {
    id,
    name,
    email,
    joinedAt,
    isBanned,
    balanceCents,
    debtCents,
    seatedAt,
  } = player;
  return (
    <section>
      <h2 className="caps text-state">{name}</h2>
      <div className="text-text-muted flex flex-wrap gap-x-4 wrap-anywhere">
        <span>{email ?? "Guest"}</span>
        <span className="select-all">{id}</span>
        <span>Joined {timeText(joinedAt)}</span>
        <span>Balance {formatCredits(balanceCents)}</span>
        <span>Debt {formatCredits(debtCents)}</span>
      </div>
      {seatedAt.length > 0 && <p>Credits are at {seatedAt.join(", ")}</p>}
      {isBanned && <p className="text-error">Banned</p>}
      <PlayerKeys player={player} />
    </section>
  );
}

function Credits({ first }: { first: ReadonlyArray<AdminCredit> }) {
  const { rows, showMore } = usePages(first, readCredits);
  return (
    <section>
      <h2 className="caps text-heading text-accent">Credits</h2>
      <div className="overflow-x-auto">
        <table className="w-full tabular-nums">
          <thead className="text-text-muted text-left">
            <tr>
              <th className="py-2 pr-4 font-medium">What happened</th>
              <th className="px-4 text-right font-medium">Change</th>
              <th className="px-4 text-right font-medium">Balance</th>
              <th className="px-4 text-right font-medium">Debt</th>
              <th className="pl-4 font-medium">Time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((credit) => (
              <tr key={credit.id} className="border-line border-t-2">
                <td className="py-2 pr-4">{creditName(credit)}</td>
                <td className="px-4 text-right">
                  {formatNet(credit.balanceChangeCents)}
                </td>
                <td className="px-4 text-right">
                  {formatAmount(credit.balanceAfterCents)}
                </td>
                <td className="px-4 text-right whitespace-nowrap">
                  {formatAmount(credit.debtAfterCents)}
                  {credit.debtChangeCents !== 0 &&
                    ` (${formatNet(credit.debtChangeCents)})`}
                </td>
                <td className="text-text-muted pl-4 whitespace-nowrap">
                  {timeText(credit.at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showMore}
    </section>
  );
}

function Line({ children }: { children: ReactNode }) {
  return <li className="flex flex-wrap gap-x-4">{children}</li>;
}

function seatText({ players }: AdminFullRound, seat: number): string {
  const player = players.find((each) => each.seat === seat);
  const name = player?.playerId === playerId ? "this player" : player?.name;
  return `Seat ${seat}, ${name}`;
}

/** What each seat bet and came to, for a round saved without its details. */
function Totals({ round }: { round: AdminFullRound }) {
  return round.players.map(({ seat, wageredCents, netCents }) => (
    <Line key={seat}>
      <span>{seatText(round, seat)}</span>
      <span>Bet {formatAmount(wageredCents)}</span>
      <span>{formatNet(netCents)}</span>
    </Line>
  ));
}

function BlackjackRound({
  round,
  outcome,
}: {
  round: Extract<AdminFullRound, { game: "blackjack" }>;
  outcome: string;
}) {
  const { summary } = round;
  if (summary === null) {
    return (
      <>
        <li>Its cards weren’t kept.</li>
        <Totals round={round} />
      </>
    );
  }
  return (
    <>
      <Line>
        <span>Dealer</span>
        <span>{cardsText(summary.dealer)}</span>
        <span className="first-letter:uppercase">{outcome}</span>
      </Line>
      {summary.hands.map(
        ({ seat, hand, cards, result, betCents, doubled, netCents }) => (
          <Line key={`${seat} ${hand}`}>
            <span>{seatText(round, seat)}</span>
            <span>{cardsText(cards)}</span>
            <span>{RESULT_LABELS[result]}</span>
            <span>
              Bet {formatAmount(betCents)}
              {doubled && ", doubled"}
            </span>
            <span>{formatNet(netCents)}</span>
          </Line>
        ),
      )}
      {summary.insurance.map(({ seat, netCents }) => (
        <Line key={seat}>
          <span>{seatText(round, seat)}</span>
          <span>Insurance</span>
          <span>{formatNet(netCents)}</span>
        </Line>
      ))}
    </>
  );
}

function RouletteRound({
  round,
}: {
  round: Extract<AdminFullRound, { game: "roulette" }>;
}) {
  const { summary } = round;
  if (summary === null) {
    return (
      <>
        <li>Its bets weren’t kept.</li>
        <Totals round={round} />
      </>
    );
  }
  return (
    <>
      <li>Number {summary.pocket}</li>
      {summary.seats.map(({ seat, bets, netCents }) => (
        <Line key={seat}>
          <span>{seatText(round, seat)}</span>
          <span>{betsText(bets)}</span>
          <span>{formatNet(netCents)}</span>
        </Line>
      ))}
    </>
  );
}

function FullRound({
  roundRead,
  outcome,
}: {
  roundRead: Promise<AdminFullRound | null>;
  outcome: string;
}) {
  const round = use(roundRead);
  if (round === null) {
    return <LoadFailed />;
  }
  return (
    <ul className="pb-3 pl-6">
      {round.game === "blackjack" ? (
        <BlackjackRound round={round} outcome={outcome} />
      ) : (
        <RouletteRound round={round} />
      )}
    </ul>
  );
}

function Round({ round }: { round: AdminRound }) {
  const { roundId, endedAt, game, table, outcome, seat } = round;
  const [roundRead, setRoundRead] =
    useState<Promise<AdminFullRound | null> | null>(null);
  return (
    <details
      className="border-line border-t-2"
      onToggle={() => {
        if (roundRead === null) {
          setRoundRead(
            read<AdminFullRound | null>("round", {
              id: String(roundId),
            }).catch(() => null),
          );
        }
      }}
    >
      <summary className="focus-visible:focus-ring min-h-11 cursor-pointer py-3">
        <span className="ml-1 inline-flex flex-wrap gap-x-4 align-top">
          <span className="text-text-muted">{timeText(endedAt)}</span>
          <span>
            {gameLabel(game)}, {table}
          </span>
          <span>Seat {seat}</span>
          <span>Bet {formatAmount(round.wageredCents)}</span>
          <span>{formatNet(round.netCents)}</span>
        </span>
      </summary>
      {roundRead !== null && (
        <Suspense fallback={<p className="pb-3 pl-6">Loading…</p>}>
          <FullRound roundRead={roundRead} outcome={outcome} />
        </Suspense>
      )}
    </details>
  );
}

function Rounds({ first }: { first: ReadonlyArray<AdminRound> }) {
  const { rows, showMore } = usePages(first, readRounds);
  return (
    <section>
      <h2 className="caps text-heading text-accent">Rounds</h2>
      <p className="text-text-muted pb-2">A round shows here once it’s over.</p>
      {rows.map((round) => (
        <Round key={`${round.roundId} ${round.seat}`} round={round} />
      ))}
      {showMore}
    </section>
  );
}

function PlayerRecord() {
  const page = use(pageRead);
  if (page === null) {
    return <LoadFailed />;
  }
  const [player, credits, rounds] = page;
  if (player === null) {
    return <p>No player has this id.</p>;
  }
  return (
    <>
      <Player player={player} />
      <Credits first={credits} />
      <Rounds first={rounds} />
    </>
  );
}

/** One player, everything that happened to their credits, and what an admin can change. */
export default function PlayerPage() {
  return (
    <div className="bg-surface px-safe-4 h-full overflow-y-auto py-4">
      <div className="bar:mx-auto bar:max-w-keys flex flex-col gap-4">
        <h1 className="caps text-title-phone bar:text-title">
          <a
            href={ADMIN_PATH}
            className="focus-visible:focus-ring inline-flex min-h-11
              items-center"
          >
            <LuChevronLeft aria-hidden className="-ml-1 size-7" />
            Admin
          </a>
        </h1>
        <PlayerSearch />
        <PlayerRecord />
      </div>
    </div>
  );
}
