import { useState } from "react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { LuMenu } from "react-icons/lu";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogError,
  DialogKeys,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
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
import { Label } from "@/components/ui/Label";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { Progress } from "@/components/ui/Progress";
import { Switch } from "@/components/ui/Switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { contrastRatio, CONTRAST_PAIRS } from "@/styles/contrast";
import { KEY_VARIANTS } from "@/styles/keyVariants";

const PROGRESS_VALUES = [0, 40, 100] as const;
const SIGN_IN_CODE_LENGTH = 6;

const signInSchema = z.object({
  email: z.string().email("Enter an email address"),
  code: z
    .string()
    .regex(
      new RegExp(`^\\d{${SIGN_IN_CODE_LENGTH}}$`),
      `The code is ${SIGN_IN_CODE_LENGTH} digits`,
    ),
});
type SignIn = z.infer<typeof signInSchema>;

function color(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(`--color-${name}`)
    .trim();
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="caps text-heading text-accent">{title}</h2>
      {children}
    </section>
  );
}

function Swatches() {
  return (
    <ul className="grid grid-cols-2 gap-2">
      {CONTRAST_PAIRS.map(({ foreground, background, minimum }) => {
        const ratio = contrastRatio(color(foreground), color(background));
        return (
          <li
            key={`${foreground}:${background}`}
            className="text-help border-line flex flex-col gap-1 border-2 p-2"
            style={{
              background: color(background),
              color: color(foreground),
            }}
          >
            <span>
              {foreground} on {background}
            </span>
            <span>
              {ratio.toFixed(2)}:1, needs {minimum}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function SignInForm() {
  const form = useForm<SignIn>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", code: "" },
  });
  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => void form.handleSubmit(() => form.reset())(event)}
      >
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input placeholder="you@example.com" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Code</FormLabel>
              <FormControl>
                <Input inputMode="numeric" {...field} />
              </FormControl>
              <FormDescription>The code we sent you.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit">Sign in</Button>
      </form>
    </Form>
  );
}

function CodeForm() {
  const form = useForm({ defaultValues: { tableCode: "" } });
  return (
    <Form {...form}>
      <OneFieldForm
        onSubmit={(event) => void form.handleSubmit(() => form.reset())(event)}
      >
        <FormField
          control={form.control}
          name="tableCode"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Table code</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
            </FormItem>
          )}
        />
        <OneFieldFormKey>Join</OneFieldFormKey>
      </OneFieldForm>
    </Form>
  );
}

/** Every component in each variant and state, over the live table, for checking the look by eye. */
export default function StyleGuide({ onClose }: { onClose: () => void }) {
  const [switchOn, setSwitchOn] = useState(true);

  return (
    <div
      className="bg-surface fixed inset-y-0 right-0 z-30 flex w-md max-w-full
        flex-col gap-6 overflow-y-auto p-5"
    >
      <div
        className="bg-surface sticky -top-5 z-10 -mx-5 -mt-5 flex items-center
          justify-between px-5 py-4"
      >
        <h1 className="caps text-title">Style guide</h1>
        <Button variant="link" size="link" onClick={onClose}>
          Close
        </Button>
      </div>

      <Section title="Colors">
        <Swatches />
      </Section>

      <Section title="Keys">
        {KEY_VARIANTS.map((variant) => (
          <div key={variant} className="flex flex-wrap items-center gap-2">
            <Button variant={variant}>{variant}</Button>
            <Button variant={variant} disabled>
              Off
            </Button>
            <Button variant={variant} size="side" isBest>
              Best
            </Button>
          </div>
        ))}
      </Section>

      <Section title="Controls that aren't keys">
        <div className="flex items-center gap-4">
          <Button variant="icon" size="icon" aria-label="Menu">
            <LuMenu aria-hidden className="size-7" />
          </Button>
          <Button variant="link" size="link">
            Link
          </Button>
        </div>
      </Section>

      <Section title="Input and label">
        <div className="flex flex-col gap-2">
          <Label htmlFor="style-guide-amount">Bet</Label>
          <Input id="style-guide-amount" defaultValue="25" />
          <Input aria-label="Empty" placeholder="Placeholder" />
          <Input aria-label="Disabled" defaultValue="Disabled" disabled />
        </div>
      </Section>

      <Section title="Form">
        <SignInForm />
      </Section>

      <Section title="Form with one field">
        <CodeForm />
      </Section>

      <Section title="Progress">
        {PROGRESS_VALUES.map((value) => (
          <Progress key={value} value={value} aria-label={`${value}%`} />
        ))}
      </Section>

      <Section title="Switch">
        <div className="flex items-center gap-4">
          <Label className="flex items-center gap-2">
            <Switch checked={switchOn} onCheckedChange={setSwitchOn} />
            {switchOn ? "On" : "Off"}
          </Label>
          <Label className="flex items-center gap-2">
            <Switch disabled />
            Disabled
          </Label>
        </div>
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="rules">
          <TabsList>
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
            <TabsTrigger value="disabled" disabled>
              Disabled
            </TabsTrigger>
          </TabsList>
          <TabsContent value="rules">The rules tab.</TabsContent>
          <TabsContent value="shortcuts">The shortcuts tab.</TabsContent>
        </Tabs>
      </Section>

      <Section title="Menu">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="side" size="side" className="self-start">
              Open menu
            </Button>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuItem>Rules</MenuItem>
            <MenuItem>Shortcuts</MenuItem>
            <MenuSeparator />
            <MenuItem disabled>Disabled</MenuItem>
          </MenuContent>
        </Menu>
      </Section>

      <Section title="Dialog">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="side" size="side" className="self-start">
              Open dialog
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Declare bankruptcy?</DialogTitle>
            <DialogDescription>Clears your debt. Once a day.</DialogDescription>
            <DialogError>No answer yet. Try again.</DialogError>
            <DialogKeys>
              <Button variant="side">Not now</Button>
              <Button>Declare</Button>
            </DialogKeys>
          </DialogContent>
        </Dialog>
      </Section>
    </div>
  );
}
