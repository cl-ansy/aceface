import { useEffect, useId, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/Button";
import { DialogError } from "@/components/ui/Dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  OneFieldForm,
  OneFieldFormKey,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { ShareTable } from "@/scene/common/panels/ShareTable";
import {
  GAME_LABELS,
  NEW_TABLE_FAILURE_TEXT,
} from "@/scene/common/panels/tableText";
import { useSwitchProblem } from "@/scene/common/panels/useSwitchProblem";
import {
  canSwitchTableAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/switching";
import {
  makeTableAtom,
  newTableAtom,
  newTableGameAtom,
} from "@/state/tableAtoms";

import { GAME_NAMES, MAX_TABLE_NAME_LENGTH } from "../../../../apiContract.ts";

function NewTableForm() {
  const newTable = useAtomValue(newTableAtom);
  const [startGame] = useState(useAtomValue(newTableGameAtom));
  const makeTable = useSetAtom(makeTableAtom);
  const isMaking = newTable?.kind === "making";
  const failure = newTable?.kind === "failed" ? newTable.reason : null;
  const helpId = useId();
  const failureId = useId();
  const form = useForm({
    defaultValues: {
      name: newTable === null || newTable.kind === "made" ? "" : newTable.name,
      game: startGame,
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
      <OneFieldForm
        onSubmit={(event) =>
          void form.handleSubmit(({ name, game }) => makeTable(name, game))(
            event,
          )
        }
      >
        <fieldset className="bar:col-span-2" disabled={isMaking}>
          <legend className="caps text-heading">Game</legend>
          <div className="flex gap-6">
            {GAME_NAMES.map((game) => (
              <label key={game} className="flex h-11 items-center gap-2">
                <input
                  type="radio"
                  value={game}
                  defaultChecked={game === startGame}
                  className="accent-accent focus-visible:focus-ring size-5"
                  {...form.register("game")}
                />
                {GAME_LABELS[game]}
              </label>
            ))}
          </div>
        </fieldset>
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
                  autoFocus
                  maxLength={MAX_TABLE_NAME_LENGTH}
                  readOnly={isMaking}
                  {...field}
                />
              </FormControl>
              <FormDescription id={helpId}>
                Your table is in Player tables while someone is seated, and
                anyone can join.
              </FormDescription>
              <FormMessage id={failureId} role="alert">
                {failure !== null && NEW_TABLE_FAILURE_TEXT[failure]}
              </FormMessage>
            </FormItem>
          )}
        />
        <OneFieldFormKey disabled={isMaking}>
          {isMaking ? "Making…" : "Make table"}
        </OneFieldFormKey>
      </OneFieldForm>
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
      <ShareTable
        place={{ lobby: null, table: code }}
        takesFocus={startedWithForm}
      >
        <Button disabled={!canSwitch} onClick={() => switchTable(code)}>
          {isLeaving ? "Leaving…" : "Go to table"}
        </Button>
      </ShareTable>
      {problem !== null && <DialogError>{problem}</DialogError>}
    </>
  );
}

export function NewTable() {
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
