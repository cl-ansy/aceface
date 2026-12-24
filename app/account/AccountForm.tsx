import { useId, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { accountFieldsSchema, FAILURE_TEXT } from "@/account/accountText";
import type { AccountField } from "@/account/accountText";
import { Button } from "@/components/ui/Button";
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
import { cn } from "@/lib/utils";
import type { AccountFailure } from "@/session/accountRequests";

import { MIN_PASSWORD_LENGTH } from "../../apiContract.ts";

const FIELDS: ReadonlyArray<AccountField> = [
  "email",
  "currentPassword",
  "newPassword",
  "name",
];

/** What browsers and password managers go by. */
const AUTOCOMPLETE = {
  email: "username",
  currentPassword: "current-password",
  newPassword: "new-password",
  name: "off",
} as const satisfies Record<AccountField, string>;

/** The field a failure is about. The rest show under the last one. */
const FAILURE_FIELDS: Readonly<Partial<Record<AccountFailure, AccountField>>> =
  {
    invalidEmail: "email",
    wrongPassword: "currentPassword",
  };

/** An email or a password is case-sensitive and long, so it isn't set like an amount. */
const FIELD_TEXT = "text-body-large font-sans font-medium";

function EmailInput(props: ComponentProps<typeof Input>) {
  return (
    <FormControl>
      <Input type="email" inputMode="email" className={FIELD_TEXT} {...props} />
    </FormControl>
  );
}

function NameInput(props: ComponentProps<typeof Input>) {
  return (
    <FormControl>
      <Input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...props}
      />
    </FormControl>
  );
}

function PasswordInput(props: ComponentProps<typeof Input>) {
  const [isShown, setShown] = useState(false);
  return (
    <div className="relative">
      <FormControl>
        <Input
          type={isShown ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={`${FIELD_TEXT} pr-18`}
          {...props}
        />
      </FormControl>
      <Button
        type="button"
        variant="link"
        size="link"
        aria-label={isShown ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 px-4"
        onClick={() => setShown(!isShown)}
      >
        {isShown ? "Hide" : "Show"}
      </Button>
    </div>
  );
}

const INPUTS = {
  email: EmailInput,
  currentPassword: PasswordInput,
  newPassword: PasswordInput,
  name: NameInput,
} as const satisfies Record<AccountField, typeof EmailInput>;

/** An email, passwords, both or a name, with what went wrong under the field it's about. */
export function AccountForm({
  labels,
  email = "",
  username,
  button,
  busyButton,
  children,
  onSubmit,
}: {
  /** The fields to show. */
  labels: Readonly<Partial<Record<AccountField, string>>>;
  email?: string;
  /** Whose password it is, shown but fixed, when the form has no email to fill in. */
  username?: string;
  button: string;
  busyButton: string;
  children?: ReactNode;
  /** Answers with why it failed, or null. */
  onSubmit: (
    fields: Record<AccountField, string>,
  ) => Promise<AccountFailure | null>;
}) {
  const shown = FIELDS.filter((field) => labels[field] !== undefined);
  const defaultValues = {
    email,
    currentPassword: "",
    newPassword: "",
    name: "",
  };
  const form = useForm({
    resolver: zodResolver(accountFieldsSchema(shown)),
    defaultValues,
  });
  const usernameId = useId();
  const { isSubmitting } = form.formState;
  // The fields go in pairs, so an odd one out has the key beside it, under
  // its label's height.
  const isBesideField =
    (shown.length + (username === undefined ? 0 : 1)) % 2 === 1;
  const firstEmpty = shown.find((field) => defaultValues[field] === "");

  function fieldFor(reason: AccountFailure): AccountField {
    return FAILURE_FIELDS[reason] ?? shown.at(-1) ?? "email";
  }

  return (
    <Form {...form}>
      <form
        // The browser's own check would speak before ours.
        noValidate
        className="bar:grid-cols-2 mt-3 grid gap-x-2 gap-y-4"
        onSubmit={(event) =>
          void form.handleSubmit(async (fields) => {
            const reason = await onSubmit(fields);
            if (reason !== null) {
              form.setError(
                fieldFor(reason),
                { message: FAILURE_TEXT[reason] },
                { shouldFocus: true },
              );
            }
          })(event)
        }
      >
        {username !== undefined && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={usernameId}>Email</Label>
            <Input
              id={usernameId}
              readOnly
              // The dialog focuses its first field in the tab order.
              tabIndex={-1}
              type="email"
              autoComplete="username"
              className={`${FIELD_TEXT} text-text-muted bg-transparent`}
              value={username}
            />
          </div>
        )}
        {shown.map((name) => (
          <FormField
            key={name}
            control={form.control}
            name={name}
            render={({ field }) => {
              const Field = INPUTS[name];
              return (
                <FormItem>
                  <FormLabel>{labels[name]}</FormLabel>
                  <Field
                    autoComplete={AUTOCOMPLETE[name]}
                    autoFocus={name === firstEmpty}
                    readOnly={isSubmitting}
                    {...field}
                  />
                  {name === "newPassword" && (
                    <FormDescription>
                      At least {MIN_PASSWORD_LENGTH} characters.
                    </FormDescription>
                  )}
                  <FormMessage role="alert" />
                </FormItem>
              );
            }}
          />
        ))}
        {children}
        <Button
          type="submit"
          className={cn("bar:col-start-2", isBesideField && "bar:mt-6")}
          disabled={isSubmitting}
        >
          {isSubmitting ? busyButton : button}
        </Button>
      </form>
    </Form>
  );
}
