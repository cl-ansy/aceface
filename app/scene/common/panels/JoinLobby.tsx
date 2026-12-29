import { useAtomValue, useSetAtom } from "jotai";
import { useForm, useWatch } from "react-hook-form";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  OneFieldForm,
  OneFieldFormKey,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { JOIN_FAILURE_TEXT } from "@/scene/common/panels/tableText";
import { canSwitchTableAtom, tableSwitchAtom } from "@/state/switching";
import { joinLobbyAtom } from "@/state/tableAtoms";

import type { OpenLobby } from "../../../../apiContract.ts";

/** Goes to a lobby by its code. The field takes no focus as the sheet opens, or a phone's keyboard would cover the list. */
export function JoinLobby({
  listed,
}: {
  /** The lobbies with a row, which says itself when you're leaving for it. */
  listed: ReadonlyArray<OpenLobby>;
}) {
  const joinLobby = useSetAtom(joinLobbyAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const tableSwitch = useAtomValue(tableSwitchAtom);
  const isLeaving = tableSwitch?.status === "leaving";
  const isRowLeaving = listed.some(({ code }) => code === tableSwitch?.lobby);
  const form = useForm({
    defaultValues: { code: "" },
  });
  const { isSubmitting } = form.formState;
  const isEmpty =
    useWatch({ control: form.control, name: "code" }).trim() === "";
  return (
    <Form {...form}>
      <OneFieldForm
        className="max-bar:grid-cols-[minmax(0,1fr)_--spacing(29)] items-center
          gap-y-1.5"
        onSubmit={(event) =>
          void form.handleSubmit(async ({ code }) => {
            const failure = await joinLobby(code.trim());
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
            // On the form's own grid, so an error goes under the key too.
            <FormItem className="contents">
              <FormLabel className="col-span-2">Code</FormLabel>
              <FormControl>
                <Input
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  className="uppercase"
                  readOnly={isSubmitting || isLeaving}
                  spellCheck={false}
                  {...field}
                />
              </FormControl>
              <OneFieldFormKey
                className="bar:mt-0"
                disabled={isEmpty || isSubmitting || !canSwitch}
              >
                {isLeaving && !isRowLeaving ? "Leaving…" : "Join"}
              </OneFieldFormKey>
              <FormMessage role="alert" className="col-span-2" />
            </FormItem>
          )}
        />
      </OneFieldForm>
    </Form>
  );
}
