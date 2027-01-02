import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSoundPlayer } from "@/audio/soundPlayer";

const FILES = {
  slide: ["/slide-1.mp3", "/slide-2.mp3", "/slide-3.mp3"],
  knock: ["/knock-1.mp3"],
};
const FILE_COUNT = 4;

type Played = { path: string; gain: number; pitch: number };

class FakeParam {
  #value = 1;
  get value(): number {
    return this.#value;
  }
  set value(value: number) {
    if (!Number.isFinite(value)) {
      throw new TypeError("The provided float value is non-finite.");
    }
    this.#value = value;
  }
  setValueAtTime(value: number): void {
    this.value = value;
  }
  /** Goes straight to where the ramp ends. */
  linearRampToValueAtTime(value: number): void {
    this.value = value;
  }
}

class FakeNode {
  target: FakeNode | null = null;
  readonly gain = new FakeParam();
  connect(target: FakeNode): FakeNode {
    this.target = target;
    return target;
  }
}

/** The gain of everything from this node to the speakers, or 0 when it doesn't reach them. */
function gainToSpeakers(node: FakeNode | null, speakers: FakeNode): number {
  if (node === null) {
    return 0;
  }
  return node === speakers
    ? 1
    : node.gain.value * gainToSpeakers(node.target, speakers);
}

class FakeSource extends EventTarget {
  buffer: { path: string } | null = null;
  readonly playbackRate = new FakeParam();
  readonly node = new FakeNode();
  /** When it ends by the context's clock, if it's told to. */
  stopsAt: number | null = null;
  stopCount = 0;
  readonly #onStart: () => void;

  constructor(onStart: () => void) {
    super();
    this.#onStart = onStart;
  }
  connect(target: FakeNode): FakeNode {
    return this.node.connect(target);
  }
  start(): void {
    this.#onStart();
  }
  stop(when = 0): void {
    this.stopsAt = when;
    this.stopCount += 1;
  }
}

const contexts: Array<FakeAudioContext> = [];
/** By the context's clock, in seconds. */
const NOW = 5;

/** Suspended until it's resumed, and its state changes a moment after it's asked, as a browser's does. A file decodes to its path. */
class FakeAudioContext extends EventTarget {
  constructor() {
    super();
    contexts.push(this);
  }

  state: string = "suspended";
  readonly currentTime = NOW;
  readonly sources: Array<FakeSource> = [];
  readonly destination = new FakeNode();
  readonly played: Array<Played> = [];

  async resume(): Promise<void> {
    await settled();
    this.become("running");
  }
  async suspend(): Promise<void> {
    await settled();
    this.become("suspended");
  }
  become(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
  createGain(): FakeNode {
    return new FakeNode();
  }
  createBufferSource() {
    const source = new FakeSource(() => {
      this.played.push({
        path: source.buffer?.path ?? "",
        gain: gainToSpeakers(source.node.target, this.destination),
        pitch: source.playbackRate.value,
      });
    });
    this.sources.push(source);
    return source;
  }
  async decodeAudioData(bytes: ArrayBuffer): Promise<{ path: string }> {
    const path = new TextDecoder().decode(bytes);
    if (path.startsWith("<!doctype")) {
      throw new DOMException("Unable to decode audio data", "EncodingError");
    }
    return { path };
  }
}

const fetched = vi.fn<(path: string) => void>();
const errors = vi.fn<(...args: Array<unknown>) => void>();
/** What the host sends for a path in place of the file. */
const answers = new Map<string, { ok: boolean; body: string }>();

beforeEach(() => {
  fetched.mockReset();
  errors.mockReset();
  answers.clear();
  contexts.length = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.spyOn(console, "error").mockImplementation(errors);
  vi.stubGlobal("fetch", async (path: string) => {
    fetched(path);
    const { ok, body } = answers.get(path) ?? { ok: true, body: path };
    return {
      ok,
      status: ok ? 200 : 404,
      arrayBuffer: async () => new TextEncoder().encode(body).buffer,
    };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function settled(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** A player with its files in, after the player's first gesture. */
async function readyPlayer() {
  const player = createSoundPlayer(FILES);
  player.load();
  player.resume();
  await settled();
  return player;
}

/** What has started on the page's contexts, of which a player should make one. */
function played(): Array<Played> {
  return contexts.flatMap((context) => context.played);
}

function playedPaths(): Array<string> {
  return played().map(({ path }) => path);
}

it("plays a sound as it is when nothing else is asked", async () => {
  const player = await readyPlayer();

  player.play("knock");

  expect(played()).toEqual([{ path: "/knock-1.mp3", gain: 1, pitch: 1 }]);
});

it("plays a sound with the gain and the pitch asked for", async () => {
  const player = await readyPlayer();

  player.play("knock", { gain: 0.5, pitch: 1.25 });

  expect(played()).toEqual([{ path: "/knock-1.mp3", gain: 0.5, pitch: 1.25 }]);
});

it("plays each variation in turn", async () => {
  const player = await readyPlayer();

  for (let count = 0; count < 4; count += 1) {
    player.play("slide");
  }

  expect(playedPaths()).toEqual([...FILES.slide, FILES.slide[0]]);
});

/** A player whose files came in from last to first. */
async function backwardsPlayer() {
  const answer = fetch;
  vi.stubGlobal("fetch", async (path: string) => {
    const index = FILES.slide.indexOf(path);
    for (let turn = index; turn < FILES.slide.length; turn += 1) {
      await settled();
    }
    return answer(path);
  });
  const player = createSoundPlayer(FILES);
  player.load();
  player.resume();
  for (let turn = 0; turn <= FILES.slide.length + 1; turn += 1) {
    await settled();
  }
  return player;
}

it("plays the variation asked for, whatever order the files came in", async () => {
  const player = await backwardsPlayer();

  for (const variation of [0, 1, 2, 0]) {
    player.play("slide", { variation });
  }

  expect(playedPaths()).toEqual([...FILES.slide, FILES.slide[0]]);
});

it("keeps its turns when one variation is asked for between them", async () => {
  const player = await readyPlayer();

  player.play("slide");
  player.play("slide", { variation: 2 });
  player.play("slide");

  expect(playedPaths()).toEqual([
    "/slide-1.mp3",
    "/slide-3.mp3",
    "/slide-2.mp3",
  ]);
});

it("plays nothing when the variation asked for didn't load", async () => {
  answers.set("/slide-2.mp3", { ok: false, body: "Not found" });
  const player = await readyPlayer();

  player.play("slide", { variation: 1 });

  expect(played()).toEqual([]);
});

it("turns a sound down by the effects' gain", async () => {
  const player = await readyPlayer();

  player.setEffectsGain(0.5);
  player.play("knock", { gain: 0.5 });

  expect(played()[0]?.gain).toBe(0.25);
});

it("keeps an effects' gain set before the first gesture", async () => {
  const player = createSoundPlayer(FILES);
  player.setEffectsGain(0.25);
  player.load();
  player.resume();
  await settled();

  player.play("knock");

  expect(played()[0]?.gain).toBe(0.25);
});

it("drops a sound asked for while it's suspended", async () => {
  const player = await readyPlayer();
  player.suspend();
  await settled();

  player.play("knock");
  player.resume();
  await settled();

  expect(played()).toEqual([]);
});

it("drops a sound asked for before the suspend is through", async () => {
  const player = await readyPlayer();
  player.suspend();

  player.play("knock");

  expect(played()).toEqual([]);
});

it("plays again once it's resumed", async () => {
  const player = await readyPlayer();
  player.suspend();
  await settled();
  player.resume();
  await settled();

  player.play("knock");

  expect(playedPaths()).toEqual(["/knock-1.mp3"]);
});

it("plays on when it's resumed before the suspend is through", async () => {
  const player = await readyPlayer();
  player.suspend();
  player.resume();
  await settled();

  player.play("knock");

  expect(playedPaths()).toEqual(["/knock-1.mp3"]);
});

it("plays after the next gesture when the browser refuses the first", async () => {
  vi.spyOn(FakeAudioContext.prototype, "resume").mockRejectedValueOnce(
    new DOMException("Not allowed", "NotAllowedError"),
  );
  const player = await readyPlayer();
  player.resume();
  await settled();

  player.play("knock");

  expect(playedPaths()).toEqual(["/knock-1.mp3"]);
});

it("drops a sound whose file isn't in yet", async () => {
  const player = createSoundPlayer(FILES);
  player.load();
  player.resume();

  player.play("knock");
  await settled();

  expect(played()).toEqual([]);
});

it("plays files that came before the first gesture", async () => {
  const player = createSoundPlayer(FILES);
  player.load();
  await settled();
  player.resume();
  await settled();

  player.play("knock");

  expect(playedPaths()).toEqual(["/knock-1.mp3"]);
});

it("plays files that came after the first gesture", async () => {
  const player = createSoundPlayer(FILES);
  player.resume();
  await settled();
  player.load();
  await settled();

  player.play("knock");

  expect(playedPaths()).toEqual(["/knock-1.mp3"]);
});

it("makes no context before the first gesture", async () => {
  const player = createSoundPlayer(FILES);

  player.load();
  player.suspend();
  player.play("knock");
  await settled();

  expect(contexts).toEqual([]);
});

it("fetches each file once", async () => {
  const player = await readyPlayer();

  player.load();
  await settled();

  expect(fetched).toHaveBeenCalledTimes(FILE_COUNT);
});

// The host answers a missing path with the page itself and a 200.
const BAD_ANSWERS = [
  ["is missing", { ok: false, body: "Not found" }],
  ["won't decode", { ok: true, body: "<!doctype html>" }],
] as const;

it.each(BAD_ANSWERS)(
  "plays the other variations when one %s",
  async (_, answer) => {
    answers.set("/slide-2.mp3", answer);
    const player = await readyPlayer();

    for (let count = 0; count < 3; count += 1) {
      player.play("slide");
    }

    expect(playedPaths()).toEqual([
      "/slide-1.mp3",
      "/slide-3.mp3",
      "/slide-1.mp3",
    ]);
  },
);

it.each(BAD_ANSWERS)("reports a file once when it %s", async (_, answer) => {
  answers.set("/knock-1.mp3", answer);
  const player = await readyPlayer();

  player.play("knock");
  player.play("knock");

  expect(errors).toHaveBeenCalledTimes(1);
});

it("stays silent in a browser with no audio", async () => {
  vi.stubGlobal("AudioContext", undefined);
  const player = createSoundPlayer(FILES);
  player.load();

  const use = () => {
    player.resume();
    player.setEffectsGain(0.5);
    player.play("knock");
    player.suspend();
    player.resume();
  };

  expect(use).not.toThrow();
});

it("doesn't throw at whoever asks for a gain that isn't a number", async () => {
  const player = await readyPlayer();

  expect(() => player.play("knock", { gain: Number.NaN })).not.toThrow();
});

/** A slide that's playing, on a context that can be interrupted. */
async function playingSlide({ isStoppable = true } = {}) {
  const player = await readyPlayer();
  player.play("slide", { isStoppable });
  const [context] = contexts;
  const source = context?.sources[0];
  if (context === undefined || source === undefined) {
    throw new Error("Nothing is playing");
  }
  return { player, context, source };
}

describe("a stoppable sound", () => {
  it("fades out before it's stopped", async () => {
    const { player, context, source } = await playingSlide();

    player.stop("slide");

    expect([
      (source.stopsAt ?? 0) > NOW,
      gainToSpeakers(source.node.target, context.destination),
    ]).toEqual([true, 0]);
  });

  it("isn't faded again when it's stopped twice", async () => {
    const { player, source } = await playingSlide();
    player.stop("slide");

    player.stop("slide");

    expect(source.stopCount).toBe(1);
  });

  it("plays on when another sound is stopped", async () => {
    const { player, source } = await playingSlide();

    player.stop("knock");

    expect(source.stopsAt).toBeNull();
  });

  it("isn't stopped once it has ended", async () => {
    const { player, source } = await playingSlide();
    source.dispatchEvent(new Event("ended"));

    player.stop("slide");

    expect(source.stopsAt).toBeNull();
  });

  it("ends at once as the page suspends", async () => {
    const { player, source } = await playingSlide();

    player.suspend();

    expect(source.stopsAt).toBe(0);
  });

  it("ends at once when the browser interrupts it", async () => {
    const { context, source } = await playingSlide();

    context.become("interrupted");

    expect(source.stopsAt).toBe(0);
  });

  it("ends at once when it's interrupted in its fade", async () => {
    const { player, context, source } = await playingSlide();
    player.stop("slide");

    context.become("interrupted");

    expect(source.stopsAt).toBe(0);
  });

  it("is the only kind that ends with the page's sound", async () => {
    const { player, source } = await playingSlide({ isStoppable: false });

    player.suspend();
    await settled();

    expect(source.stopsAt).toBeNull();
  });
});

it("stops nothing before the first gesture", () => {
  const player = createSoundPlayer(FILES);

  expect(() => player.stop("slide")).not.toThrow();
});

it("plays a sound again after it's stopped", async () => {
  const player = await readyPlayer();
  player.play("knock", { isStoppable: true });
  player.stop("knock");

  player.play("knock", { isStoppable: true });

  expect(played().map(({ gain }) => gain)).toEqual([1, 1]);
});
