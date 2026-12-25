import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/Button";
import { DialogKeys } from "@/components/ui/Dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { tablePath } from "@/connection/tablePath";
import { copyText } from "@/lib/clipboard";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  copyOutcomeText,
  HAND_IN_THE_WAY,
  JOIN_FAILURE_TEXT,
  LOBBY_FAILURE_TEXT,
  lobbyName,
  NEW_TABLE_FAILURE_TEXT,
  lobbyStatusText,
  REFRESHING,
  SWITCH_FAILED,
} from "@/scene/blackjack/tableText";
import type { LobbyTable } from "@/session/tableRequests";
import {
  canSwitchTableAtom,
  currentTableAtom,
  isHandInTheWayAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";
import {
  joinTableAtom,
  loadLobbyAtom,
  lobbyAtom,
  makeTableAtom,
  newTableAtom,
} from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

import { MAX_TABLE_NAME_LENGTH } from "../../../apiContract.ts";

const codeSchema = z.object({
  code: z.string().trim().min(1, "Enter a table’s code"),
});

/** Why you can't go to another table, or couldn't, or null. */
function useSwitchProblem(): string | null {
  const isHandInTheWay = useAtomValue(isHandInTheWayAtom);
  const hasFailed = useAtomValue(tableSwitchAtom)?.status === "failed";
  if (isHandInTheWay) {
    return HAND_IN_THE_WAY;
  }
  return hasFailed ? SWITCH_FAILED : null;
}

/** Text to share, in a field so that it can be selected. */
function SharedText({
  label,
  text,
  autoFocus,
}: {
  label: string;
  text: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        autoFocus={autoFocus}
        readOnly
        value={text}
        onFocus={(event) => event.target.select()}
      />
    </div>
  );
}

/** A table's code and link, and a key that copies the link. */
function ShareTable({
  code,
  takesFocus,
  children,
}: {
  code: string;
  /** Whether it's in place of a form that had the focus. */
  takesFocus?: boolean;
  /** The main key, if there's something to do but copy. */
  children?: ReactNode;
}) {
  const [isCopied, setCopied] = useState<boolean | null>(null);
  const link = `${location.origin}${tablePath(code)}`;
  return (
    <>
      <p>Friends can join with the code or the link.</p>
      <div className="bar:grid-cols-2 mt-3 grid gap-x-2 gap-y-4">
        <SharedText label="Code" text={code} autoFocus={takesFocus} />
        <SharedText label="Link" text={link} />
      </div>
      <p role="status" className="mt-2 empty:hidden">
        {isCopied !== null && copyOutcomeText(isCopied)}
      </p>
      <DialogKeys>
        <Button
          variant={children === undefined ? "main" : "side"}
          onClick={() => void copyText(link).then(setCopied)}
        >
          Copy link
        </Button>
        {children}
      </DialogKeys>
    </>
  );
}

function NewTableForm() {
  const newTable = useAtomValue(newTableAtom);
  const makeTable = useSetAtom(makeTableAtom);
  const isMaking = newTable?.kind === "making";
  const failure = newTable?.kind === "failed" ? newTable.reason : null;
  const helpId = useId();
  const failureId = useId();
  const form = useForm({
    defaultValues: {
      name: newTable === null || newTable.kind === "made" ? "" : newTable.name,
    },
  });
  const { setFocus } = form;
  useEffect(() => {
    if (failure !== null) {
      setFocus("name");
    }
  }, [failure, setFocus]);
  return (
    <Form {...form}>
      <form
        className="bar:grid-cols-2 mt-2 grid gap-x-2 gap-y-4"
        onSubmit={(event) =>
          void form.handleSubmit(({ name }) => makeTable(name))(event)
        }
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name (optional)</FormLabel>
              <FormControl>
                <Input
                  aria-describedby={
                    failure === null ? helpId : `${helpId} ${failureId}`
                  }
                  aria-invalid={failure === "nameNotAllowed"}
                  autoComplete="off"
                  maxLength={MAX_TABLE_NAME_LENGTH}
                  readOnly={isMaking}
                  {...field}
                />
              </FormControl>
              <FormDescription id={helpId}>
                Your table is in the lobby while someone is seated, and anyone
                can join.
              </FormDescription>
              <FormMessage id={failureId} role="alert">
                {failure !== null && NEW_TABLE_FAILURE_TEXT[failure]}
              </FormMessage>
            </FormItem>
          )}
        />
        {/* Level with the field, under its label. */}
        <Button type="submit" className="bar:mt-6" disabled={isMaking}>
          {isMaking ? "Making…" : "Make table"}
        </Button>
      </form>
    </Form>
  );
}

function NewTableScreen() {
  const newTable = useAtomValue(newTableAtom);
  const [startedWithForm] = useState(newTable?.kind !== "made");
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const isLeaving = useAtomValue(tableSwitchAtom)?.status === "leaving";
  const switchTable = useSetAtom(switchTableAtom);
  const problem = useSwitchProblem();
  if (newTable?.kind === "failed" && newTable.reason === "tooManyTables") {
    return (
      <p role="alert" className="text-error">
        {NEW_TABLE_FAILURE_TEXT[newTable.reason]}
      </p>
    );
  }
  if (newTable?.kind !== "made") {
    return <NewTableForm />;
  }
  const { code } = newTable;
  return (
    <>
      <ShareTable code={code} takesFocus={startedWithForm}>
        <Button disabled={!canSwitch} onClick={() => switchTable(code)}>
          {isLeaving ? "Leaving…" : "Go to table"}
        </Button>
      </ShareTable>
      {problem !== null && (
        <p role="alert" className="text-error mt-2">
          {problem}
        </p>
      )}
    </>
  );
}

function NewTable() {
  const kind = useAtomValue(newTableAtom)?.kind;
  return (
    <>
      <p
        role="status"
        className={kind === "made" ? "caps text-heading" : "sr-only"}
      >
        {kind === "making" && "Making your table…"}
        {kind === "made" && "Table made"}
      </p>
      <NewTableScreen />
    </>
  );
}

/** A table in the lobby, with a key that goes there unless you're at it. */
function LobbyRow({ table }: { table: LobbyTable }) {
  const isHere = useAtomValue(currentTableAtom) === table.code;
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const tableSwitch = useAtomValue(tableSwitchAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const name = lobbyName(table);
  // Shown too, since two tables can have one name, "Main table" included.
  const code = table.name === null ? null : table.code;
  const fullName = code === null ? name : `${name} ${code}`;
  const isFull = table.seatsTaken >= table.seats;
  const isLeaving =
    tableSwitch?.status === "leaving" && tableSwitch.table === table.code;
  return (
    <li
      className="border-line relative flex items-center justify-between gap-4
        border-b-2 py-3 last:border-b-0"
    >
      <div className="min-w-0">
        <div className="text-balance wrap-break-word">
          <span
            className={cn("caps text-state mr-2", isFull && "text-text-muted")}
          >
            {name}
          </span>{" "}
          {code !== null && (
            // A column of its own from `bar`: the key's width and a gap from the end.
            <span
              className="text-text-muted bar:absolute
                bar:right-[calc(var(--spacing-side-key-short)+--spacing(6))]
                bar:top-1/2 bar:-translate-y-1/2"
            >
              {code}
            </span>
          )}
        </div>
        <div className="text-text-muted bar:gap-x-6 mt-1 flex flex-wrap gap-x-4">
          <span className="capitalize">{table.game}</span>
          <span>Min {formatAmount(table.minBetCents)}</span>
          <span>
            <span aria-hidden>
              <span
                className={cn(
                  table.seatsTaken > 0 && !isFull && "text-text font-bold",
                )}
              >
                {table.seatsTaken}
              </span>
              /{table.seats} seated
            </span>
            <span className="sr-only">
              {table.seatsTaken} of {table.seats} seats taken
            </span>
          </span>
        </div>
      </div>
      {isHere ? (
        <span className="shrink-0">You’re here</span>
      ) : (
        <Button
          variant="side"
          size="side"
          className="min-w-side-key-short"
          aria-label={isLeaving ? undefined : `Join ${fullName}`}
          disabled={!canSwitch || isFull}
          onClick={() => switchTable(table.code)}
        >
          {isLeaving ? "Leaving…" : "Join"}
        </Button>
      )}
    </li>
  );
}

function LobbyList() {
  const lobby = useAtomValue(lobbyAtom);
  const loadLobby = useSetAtom(loadLobbyAtom);
  const problem = useSwitchProblem();
  const status = lobby?.status ?? "loading";
  const tables = lobby?.tables ?? null;
  const hasRows = tables !== null && tables.length > 0;
  return (
    <>
      {/* One element throughout, since a screen reader only reads changes to
          a live region it already knows. */}
      <p role="status" className={hasRows ? "sr-only" : "text-text-muted"}>
        {lobbyStatusText(status, tables)}
      </p>
      {hasRows && (
        // Into the sheet's margin, so the scroll bar isn't drawn over the keys.
        <ul className="-mr-4 overflow-y-auto pr-4">
          {tables.map((table) => (
            <LobbyRow key={table.code} table={table} />
          ))}
        </ul>
      )}
      {status !== "loading" && status !== "loaded" && (
        <p role="alert" className="text-error mt-2">
          {LOBBY_FAILURE_TEXT[status]}
        </p>
      )}
      {problem !== null && (
        <p role="alert" className="text-error mt-2">
          {problem}
        </p>
      )}
      {/* Never off while it loads, which would drop its focus. */}
      <Button
        variant="side"
        size="side"
        className="min-w-side-key mt-5 self-end"
        onClick={() => void loadLobby()}
      >
        {status === "loading" && tables !== null ? REFRESHING : "Refresh"}
      </Button>
    </>
  );
}

function JoinTable() {
  const joinTable = useSetAtom(joinTableAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const isLeaving = useAtomValue(tableSwitchAtom)?.status === "leaving";
  const problem = useSwitchProblem();
  const form = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "" },
  });
  const { isSubmitting } = form.formState;
  return (
    <Form {...form}>
      <form
        className="bar:grid-cols-2 mt-2 grid gap-x-2 gap-y-4"
        onSubmit={(event) =>
          void form.handleSubmit(async ({ code }) => {
            const failure = await joinTable(code);
            if (failure !== null) {
              form.setError(
                "code",
                { message: JOIN_FAILURE_TEXT[failure] },
                { shouldFocus: true },
              );
            }
          })(event)
        }
      >
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Code</FormLabel>
              <FormControl>
                <Input
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  autoFocus
                  className="uppercase"
                  readOnly={isSubmitting || isLeaving}
                  spellCheck={false}
                  {...field}
                />
              </FormControl>
              <FormMessage role="alert">{problem}</FormMessage>
            </FormItem>
          )}
        />
        {/* Level with the field, under its label. */}
        <Button
          type="submit"
          className="bar:mt-6"
          disabled={isSubmitting || !canSwitch}
        >
          {isLeaving ? "Leaving…" : "Join"}
        </Button>
      </form>
    </Form>
  );
}

export default function TableScreens({ dialog }: { dialog: TableDialog }) {
  const table = useAtomValue(currentTableAtom);
  switch (dialog) {
    case "lobby":
      return <LobbyList />;
    case "new":
      return <NewTable />;
    case "join":
      return <JoinTable />;
    case "invite":
      return <ShareTable code={table} />;
  }
}
