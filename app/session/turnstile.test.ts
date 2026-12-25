import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TURNSTILE_SITE_KEY } from "../../cloudflare.resources.ts";
import {
  requestTurnstileToken,
  TURNSTILE_TIMEOUT_MS,
  turnstileSiteKey,
} from "@/session/turnstile";

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TEST_SITE_KEY = "1x00000000000000000000AA";

/** As much of an element as the widget's box needs. */
class FakeElement extends EventTarget {
  readonly style: Record<string, string> = {};
  children: ReadonlyArray<FakeElement> = [];
  isFocused = false;
  isRemoved = false;
  src = "";

  constructor(readonly tagName: string) {
    super();
  }
  append(...children: ReadonlyArray<FakeElement>): void {
    this.children = [...this.children, ...children];
  }
  setAttribute(): void {}
  focus(): void {
    this.isFocused = true;
  }
  remove(): void {
    this.isRemoved = true;
  }
}

type Callbacks = Readonly<Record<string, (value?: string) => void>>;

let head: FakeElement;
let body: FakeElement;
let win: { turnstile?: unknown };
const render = vi.fn<(container: unknown, options: Callbacks) => string>();
const removeWidget = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  head = new FakeElement("head");
  body = new FakeElement("body");
  win = {};
  render.mockReset().mockReturnValue("widget-1");
  removeWidget.mockReset();
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    head,
    body,
    documentElement: {},
    createElement: (tagName: string) => new FakeElement(tagName),
  });
  vi.stubGlobal("getComputedStyle", () => ({ colorScheme: "dark" }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function latestScript(): FakeElement {
  const script = head.children.at(-1);
  if (script === undefined) {
    throw new Error("No script was added");
  }
  return script;
}

function loadScript(): void {
  win.turnstile = { render, remove: removeWidget };
  latestScript().dispatchEvent(new Event("load"));
}

/** Asks for a token, up to the widget's rendering. */
async function rendered() {
  const token = requestTurnstileToken("a-site-key");
  // Handled where the test awaits it.
  token.catch(() => undefined);
  if (win.turnstile === undefined) {
    loadScript();
  }
  await vi.advanceTimersByTimeAsync(0);
  const [, callbacks] = render.mock.lastCall ?? [];
  const box = body.children.at(-1);
  if (callbacks === undefined || box === undefined) {
    throw new Error("No widget was rendered");
  }
  return { token, callbacks, box };
}

describe("Turnstile's script", () => {
  it("is loaded from Cloudflare", async () => {
    await rendered();

    expect(head.children.map(({ src }) => src)).toEqual([SCRIPT_URL]);
  });

  it("is loaded once", async () => {
    const { callbacks } = await rendered();
    callbacks.callback?.("a-token");
    await rendered();

    expect(head.children).toHaveLength(1);
  });

  it("is added once for two requests at the same time", async () => {
    void requestTurnstileToken("a-site-key");
    void requestTurnstileToken("a-site-key");

    expect(head.children).toHaveLength(1);
    loadScript();
    await vi.advanceTimersByTimeAsync(0);
  });

  it("gives each request that waited for it a widget", async () => {
    void requestTurnstileToken("a-site-key");
    void requestTurnstileToken("a-site-key");

    loadScript();
    await vi.advanceTimersByTimeAsync(0);

    expect(render).toHaveBeenCalledTimes(2);
  });

  it("doesn't hold up a request that's aborted while it loads", async () => {
    const closed = new AbortController();
    const token = requestTurnstileToken("a-site-key", {
      signal: closed.signal,
    });

    closed.abort();

    await expect(token).rejects.toThrow("isn't needed");
    loadScript();
    await vi.advanceTimersByTimeAsync(0);
  });

  it("still loads for the others when one request is aborted", async () => {
    const closed = new AbortController();
    const aborted = requestTurnstileToken("a-site-key", {
      signal: closed.signal,
    });
    void requestTurnstileToken("a-site-key");
    closed.abort();
    await aborted.catch(() => undefined);

    loadScript();
    await vi.advanceTimersByTimeAsync(0);

    expect(render).toHaveBeenCalledOnce();
  });

  it("is a failure when it's blocked", async () => {
    const token = requestTurnstileToken("a-site-key");

    latestScript().dispatchEvent(new Event("error"));

    await expect(token).rejects.toThrow("didn't load");
  });

  it("is tried again after it was blocked", async () => {
    const blocked = requestTurnstileToken("a-site-key");
    latestScript().dispatchEvent(new Event("error"));
    await blocked.catch(() => undefined);

    const { token, callbacks } = await rendered();
    callbacks.callback?.("a-token");

    expect(await token).toBe("a-token");
  });

  it("is a failure when it never arrives", async () => {
    const token = requestTurnstileToken("a-site-key");
    const failure = expect(token).rejects.toThrow("too long");

    await vi.advanceTimersByTimeAsync(TURNSTILE_TIMEOUT_MS);

    await failure;
  });
});

describe("the widget", () => {
  it("gives a token", async () => {
    const { token, callbacks } = await rendered();

    callbacks.callback?.("a-token");

    expect(await token).toBe("a-token");
  });

  it("is only shown when it has something to ask", async () => {
    await rendered();

    expect(render).toHaveBeenCalledWith(
      expect.any(FakeElement),
      expect.objectContaining({
        sitekey: "a-site-key",
        appearance: "interaction-only",
      }),
    );
  });

  it("takes the theme's color scheme", async () => {
    await rendered();

    expect(render.mock.lastCall?.[1]).toMatchObject({ theme: "dark" });
  });

  it("stays hidden while the visitor has nothing to do", async () => {
    const { box } = await rendered();

    expect(box.style.visibility).toBe("hidden");
  });

  it("shows when there's a box to tick", async () => {
    const { box, callbacks } = await rendered();

    callbacks["before-interactive-callback"]?.();

    expect(box.style.visibility).toBe("visible");
    expect(box.isFocused).toBe(true);
  });

  it("can be clicked while a modal dialog is open", async () => {
    const { box } = await rendered();

    expect(box.style.pointerEvents).toBe("auto");
  });

  it("waits as long as it takes for the visitor", async () => {
    const { token, callbacks } = await rendered();
    callbacks["before-interactive-callback"]?.();
    await vi.advanceTimersByTimeAsync(10 * TURNSTILE_TIMEOUT_MS);

    callbacks.callback?.("a-token");

    expect(await token).toBe("a-token");
  });

  it("is a failure when nothing follows the click", async () => {
    const { token, callbacks } = await rendered();
    const failure = expect(token).rejects.toThrow("didn't answer");
    callbacks["before-interactive-callback"]?.();
    callbacks["after-interactive-callback"]?.();

    await vi.advanceTimersByTimeAsync(TURNSTILE_TIMEOUT_MS);

    await failure;
  });

  it("is a failure when it never answers", async () => {
    const { token } = await rendered();
    const failure = expect(token).rejects.toThrow("didn't answer");

    await vi.advanceTimersByTimeAsync(TURNSTILE_TIMEOUT_MS);

    await failure;
  });

  it("fails with Turnstile's code", async () => {
    const { token, callbacks } = await rendered();

    callbacks["error-callback"]?.("300010");

    await expect(token).rejects.toThrow("300010");
  });

  it("is a failure in a browser it doesn't support", async () => {
    const { token, callbacks } = await rendered();

    callbacks["unsupported-callback"]?.();

    await expect(token).rejects.toThrow("support");
  });

  it("is gone once it has answered", async () => {
    const { token, callbacks, box } = await rendered();

    callbacks.callback?.("a-token");
    await token;

    expect(removeWidget).toHaveBeenCalledWith("widget-1");
    expect(box.isRemoved).toBe(true);
  });
});

/** Asks for a token with the box in a dialog, up to the widget's rendering. */
async function renderedInDialog(signal: AbortSignal) {
  win.turnstile = { render, remove: removeWidget };
  const append = vi.fn<HTMLElement["append"]>();
  const token = requestTurnstileToken("a-site-key", {
    host: { append },
    signal,
  });
  const failure = token.then(
    () => null,
    (error: unknown) => error,
  );
  await vi.advanceTimersByTimeAsync(0);
  return { append, failure };
}

describe("a check made in a dialog", () => {
  it("shows in the dialog", async () => {
    const { append } = await renderedInDialog(new AbortController().signal);

    expect(append).toHaveBeenCalledOnce();
  });

  it("goes when the dialog closes", async () => {
    const closed = new AbortController();
    const { failure } = await renderedInDialog(closed.signal);

    closed.abort();
    await failure;

    expect(removeWidget).toHaveBeenCalledWith("widget-1");
  });

  it("is a failure when the dialog closes", async () => {
    const closed = new AbortController();
    const { failure } = await renderedInDialog(closed.signal);

    closed.abort();

    expect(await failure).toBeInstanceOf(Error);
  });

  it("never shows once the dialog has closed", async () => {
    const { append } = await renderedInDialog(AbortSignal.abort());

    expect(append).not.toHaveBeenCalled();
  });
});

describe("the site key", () => {
  it.each(["localhost", "127.0.0.1"])("is the test one on %s", (hostname) => {
    expect(turnstileSiteKey(hostname)).toBe(TEST_SITE_KEY);
  });

  it("is the live one everywhere else", () => {
    expect(turnstileSiteKey("gambaly.com")).toBe(TURNSTILE_SITE_KEY);
  });

  it("can be another test one", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "3x00000000000000000000FF");

    expect(turnstileSiteKey("localhost")).toBe("3x00000000000000000000FF");
  });
});
