import { TURNSTILE_SITE_KEY } from "../../cloudflare.resources.ts";

// Turnstile has to be loaded from this exact URL: a copy breaks when they update it.
const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Turnstile's own test key, which passes everyone. The live widget doesn't work on these hosts. */
const TEST_SITE_KEY = "1x00000000000000000000AA";
const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
]);
/** How long the script, and then the widget, can say nothing. A visitor asked to tick a box has as long as they like. */
export const TURNSTILE_TIMEOUT_MS = 20_000;

const BOX_HEADING_ID = "turnstile-heading";
const BOX_HEADING = "Quick check";
const BOX_TEXT = "Tick the box to show you're not a robot.";
const BOX_CLASS =
  "bg-surface fixed inset-x-0 top-1/2 z-60 flex -translate-y-1/2 flex-col items-center gap-2 px-2 py-4 text-center outline-none";

type RenderOptions = {
  readonly sitekey: string;
  readonly appearance: "interaction-only";
  readonly retry: "never";
  readonly theme: "dark";
  readonly "response-field": false;
  readonly callback: (token: string) => void;
  readonly "error-callback": (code: string) => boolean;
  readonly "unsupported-callback": () => void;
  readonly "before-interactive-callback": () => void;
  readonly "after-interactive-callback": () => void;
};

type Turnstile = {
  render(container: HTMLElement, options: RenderOptions): string;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export function turnstileSiteKey(hostname: string): string {
  return (
    import.meta.env.VITE_TURNSTILE_SITE_KEY ??
    (LOCAL_HOSTNAMES.has(hostname) ? TEST_SITE_KEY : TURNSTILE_SITE_KEY)
  );
}

type TokenOptions = {
  /** Where the box goes. A modal dialog's has to be inside it, since the dialog keeps the keyboard's focus. */
  readonly host?: Pick<HTMLElement, "append">;
  /** Takes the box away, for a visitor who closed what it was for. */
  readonly signal?: AbortSignal;
};

/**
 * Gets one token, which works once and for five minutes. The widget shows only
 * if Turnstile wants a box ticked. Rejects when it's blocked, the browser isn't
 * supported, the visitor doesn't pass or `signal` aborts.
 */
export async function requestTurnstileToken(
  siteKey: string,
  { host = document.body, signal }: TokenOptions = {},
): Promise<string> {
  const turnstile = await loadUnlessAborted(signal);
  signal?.throwIfAborted();
  const { box, container } = createBox();
  host.append(box);
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const giveUp = () => {
    reject(new Error("Turnstile didn't answer"));
  };
  const stop = () => {
    reject(new Error("Turnstile isn't needed any more"));
  };
  signal?.addEventListener("abort", stop);
  let timer = setTimeout(giveUp, TURNSTILE_TIMEOUT_MS);
  let widgetId: string | null = null;
  try {
    widgetId = turnstile.render(container, {
      sitekey: siteKey,
      appearance: "interaction-only",
      // Whoever asked tries again, with a new widget.
      retry: "never",
      theme: "dark",
      "response-field": false,
      callback: resolve,
      "error-callback": (code) => {
        reject(new Error(`Turnstile failed with ${code}`));
        return true;
      },
      "unsupported-callback": () => {
        reject(new Error("Turnstile doesn't support this browser"));
      },
      "before-interactive-callback": () => {
        clearTimeout(timer);
        box.style.visibility = "visible";
        // An open modal dialog would take focus back and select its field's text.
        const isBehindModal =
          host === document.body &&
          document.body.style.pointerEvents === "none";
        if (!isBehindModal) {
          box.focus();
        }
      },
      "after-interactive-callback": () => {
        clearTimeout(timer);
        timer = setTimeout(giveUp, TURNSTILE_TIMEOUT_MS);
      },
    });
    return await promise;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    if (widgetId !== null) {
      turnstile.remove(widgetId);
    }
    box.remove();
  }
}

/** An abort ends only this wait, since others can be waiting for the same script. */
async function loadUnlessAborted(signal?: AbortSignal): Promise<Turnstile> {
  signal?.throwIfAborted();
  const { promise: aborted, reject } = Promise.withResolvers<never>();
  const stop = () => {
    reject(new Error("Turnstile isn't needed any more"));
  };
  signal?.addEventListener("abort", stop);
  try {
    return await Promise.race([loadTurnstile(), aborted]);
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

let pendingLoad: Promise<Turnstile> | null = null;

/** Adds the script the first time, and again after it failed to load. */
async function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile !== undefined) {
    return window.turnstile;
  }
  pendingLoad ??= addScript().finally(() => {
    pendingLoad = null;
  });
  return pendingLoad;
}

async function addScript(): Promise<Turnstile> {
  const script = document.createElement("script");
  script.src = SCRIPT_URL;
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  script.addEventListener("load", () => {
    resolve();
  });
  script.addEventListener("error", () => {
    reject(new Error("Turnstile's script didn't load"));
  });
  const timer = setTimeout(() => {
    reject(new Error("Turnstile's script took too long to load"));
  }, TURNSTILE_TIMEOUT_MS);
  document.head.append(script);
  try {
    await promise;
  } catch (error) {
    script.remove();
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (window.turnstile === undefined) {
    throw new Error("Turnstile's script loaded without Turnstile");
  }
  return window.turnstile;
}

function createBox() {
  const heading = document.createElement("h2");
  heading.id = BOX_HEADING_ID;
  heading.className = "caps text-state";
  heading.textContent = BOX_HEADING;
  const text = document.createElement("p");
  text.className = "text-text-muted";
  text.textContent = BOX_TEXT;
  const container = document.createElement("div");
  const box = document.createElement("div");
  box.className = BOX_CLASS;
  // Not display: none, which a widget can't be sized in.
  box.style.visibility = "hidden";
  // An open modal dialog turns them off on `body`, which the box inherits.
  box.style.pointerEvents = "auto";
  box.tabIndex = -1;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", BOX_HEADING_ID);
  box.append(heading, text, container);
  return { box, container };
}
