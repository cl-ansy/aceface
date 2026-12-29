import { useEffect, useId, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/Button";
import { DialogError, DialogKeys } from "@/components/ui/Dialog";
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
import { cn } from "@/lib/utils";
import { ShareTable } from "@/scene/common/panels/ShareTable";
import {
  GAME_LABELS,
  LOBBY_MADE,
  NEW_LOBBY_FAILURE_TEXT,
  ROW_FAILURE_TEXT,
} from "@/scene/common/panels/tableText";
import { useSwitchProblem } from "@/scene/common/panels/useSwitchProblem";
import { isSavedAtom, saveForLobbyAtom } from "@/state/accountAtoms";
import { lobbyPlace } from "@/state/lobby";
import { canSwitchTableAtom, tableSwitchAtom } from "@/state/switching";
import { currentTableAtom } from "@/state/table";
import {
  joinLobbyAtom,
  makeLobbyAtom,
  newLobbyAtom,
  tableDialogAtom,
} from "@/state/tableAtoms";
import type { JoinFailure } from "@/state/tableAtoms";

import {
  GAME_NAMES,
  gameAt,
  MAIN_TABLE,
  MAX_LOBBY_TABLES,
  MAX_TABLE_NAME_LENGTH,
} from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

const TABLE_COUNTS = Array.from(
  { length: MAX_LOBBY_TABLES + 1 },
  (_, count) => count,
);

/** How many tables of a game the lobby has. */
function TableCount({
  game,
  count,
  max,
  onPick,
}: {
  game: GameName;
  count: number;
  /** The most that fit beside the other games' tables. */
  max: number;
  onPick: (count: number) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="caps text-heading">{GAME_LABELS[game]} tables</legend>
      <div className="flex gap-4">
        {TABLE_COUNTS.map((each) => (
          <label
            key={each}
            className={cn(
              "flex h-11 min-w-11 items-center gap-2",
              each > max && "text-text-muted",
            )}
          >
            <input
              type="radio"
              name={name}
              checked={each === count}
              disabled={each > max}
              className="accent-accent focus-visible:focus-ring size-5"
              onChange={() => onPick(each)}
            />
            {each}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NewLobbyForm() {
  const newLobby = useAtomValue(newLobbyAtom);
  const table = useAtomValue(currentTableAtom);
  const makeLobby = useSetAtom(makeLobbyAtom);
  const asked =
    newLobby === null || newLobby.kind === "made"
      ? { name: "", games: [gameAt(table ?? MAIN_TABLE)] }
      : newLobby;
  const [games, setGames] = useState(asked.games);
  const isMaking = newLobby?.kind === "making";
  const failure = newLobby?.kind === "failed" ? newLobby.reason : null;
  const isRefused = failure === "nameNotAllowed";
  const helpId = useId();
  const failureId = useId();
  const limitId = useId();
  const form = useForm({ defaultValues: { name: asked.name } });
  const { setFocus } = form;
  useEffect(() => {
    if (isRefused) {
      setFocus("name");
    }
  }, [isRefused, setFocus]);

  function countOf(game: GameName): number {
    return games.filter((each) => each === game).length;
  }

  function pickCount(picked: GameName, count: number) {
    setGames(
      GAME_NAMES.flatMap((game) =>
        Array.from(
          { length: game === picked ? count : countOf(game) },
          () => game,
        ),
      ),
    );
  }

  return (
    <Form {...form}>
      <form
        className="bar:grid-cols-2 mt-2 grid gap-x-2 gap-y-4"
        onSubmit={(event) =>
          void form.handleSubmit(({ name }) => makeLobby(name, games))(event)
        }
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem className="bar:pr-4">
              <FormLabel>Name (optional)</FormLabel>
              <FormControl>
                <Input
                  aria-describedby={cn(
                    !isRefused && helpId,
                    failure !== null && failureId,
                  )}
                  aria-invalid={isRefused}
                  autoComplete="off"
                  maxLength={MAX_TABLE_NAME_LENGTH}
                  readOnly={isMaking}
                  {...field}
                />
              </FormControl>
              {!isRefused && (
                <FormDescription id={helpId} className="text-pretty">
                  Your lobby is listed while someone is in it, and anyone can
                  join.
                </FormDescription>
              )}
              <FormMessage id={failureId} role="alert">
                {failure !== null && NEW_LOBBY_FAILURE_TEXT[failure]}
              </FormMessage>
            </FormItem>
          )}
        />
        <fieldset
          aria-labelledby={limitId}
          className="flex flex-col gap-4"
          disabled={isMaking}
        >
          {GAME_NAMES.map((game) => (
            <TableCount
              key={game}
              game={game}
              count={countOf(game)}
              max={MAX_LOBBY_TABLES - games.length + countOf(game)}
              onPick={(count) => pickCount(game, count)}
            />
          ))}
          <p id={limitId} className="text-text-muted text-help -mt-2.5">
            Up to {MAX_LOBBY_TABLES} tables in all.
          </p>
        </fieldset>
        {/* Never off while it's sent, which would drop its focus. A second press does nothing. */}
        <Button
          type="submit"
          className="bar:col-start-2"
          disabled={games.length === 0}
        >
          {isMaking ? "Making…" : "Make lobby"}
        </Button>
      </form>
    </Form>
  );
}

/** Asks a guest for an account in place of the form. */
function SaveFirst() {
  const setTableDialog = useSetAtom(tableDialogAtom);
  const saveForLobby = useSetAtom(saveForLobbyAtom);
  return (
    <>
      <p className="text-body-large">{NEW_LOBBY_FAILURE_TEXT.notSaved}</p>
      <DialogKeys>
        <Button
          onClick={() => {
            setTableDialog(null);
            saveForLobby();
          }}
        >
          Create account
        </Button>
      </DialogKeys>
    </>
  );
}

/** The new lobby's code and link, and the way there. */
function MadeLobby({
  code,
  games,
}: {
  code: string;
  games: ReadonlyArray<GameName>;
}) {
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const isLeaving = useAtomValue(tableSwitchAtom)?.status === "leaving";
  const joinLobby = useSetAtom(joinLobbyAtom);
  const problem = useSwitchProblem();
  const [failure, setFailure] = useState<JoinFailure | null>(null);
  const place = lobbyPlace(code, games);

  async function join(): Promise<void> {
    setFailure(null);
    setFailure(await joinLobby(code));
  }

  function label(): string {
    if (isLeaving) {
      return "Leaving…";
    }
    return place.table === null ? "Go to lobby" : "Go to table";
  }

  return (
    <>
      <ShareTable place={place}>
        {/* Never off while the lobby's looked up, which would drop its focus. Only the last press counts. */}
        <Button disabled={!canSwitch} onClick={() => void join()}>
          {label()}
        </Button>
      </ShareTable>
      {failure !== null && (
        <DialogError>{ROW_FAILURE_TEXT[failure]}</DialogError>
      )}
      {problem !== null && <DialogError>{problem}</DialogError>}
    </>
  );
}

function NewLobbyScreen() {
  const newLobby = useAtomValue(newLobbyAtom);
  const isSaved = useAtomValue(isSavedAtom);
  if (newLobby?.kind === "made") {
    return <MadeLobby code={newLobby.code} games={newLobby.games} />;
  }
  const failure = newLobby?.kind === "failed" ? newLobby.reason : null;
  if (!isSaved || failure === "notSaved") {
    return <SaveFirst />;
  }
  if (failure === "tooManyLobbies") {
    return (
      <p role="alert" className="text-error">
        {NEW_LOBBY_FAILURE_TEXT[failure]}
      </p>
    );
  }
  return <NewLobbyForm />;
}

/** Hosts a lobby: its name and tables, then its link once it's made. */
export function NewLobby() {
  const kind = useAtomValue(newLobbyAtom)?.kind;
  return (
    <>
      <p role="status" className="sr-only">
        {kind === "making" && "Making your lobby…"}
        {kind === "made" && LOBBY_MADE}
      </p>
      <NewLobbyScreen />
    </>
  );
}
