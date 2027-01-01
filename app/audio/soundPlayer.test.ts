import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

const contexts: Array<FakeAudioContext> = [];

/** Suspended until it's resumed, and its state changes a moment after it's asked, as a browser's does. A file decodes to its path. */
class FakeAudioContext {
  constructor() {
    contexts.push(this);
  }

  state: AudioContextState = "suspended";
  readonly destination = new FakeNode();
  readonly played: Array<Played> = [];

  async resume(): Promise<void> {
    await settled();
    this.state = "running";
  }
  async suspend(): Promise<void> {
    await settled();
    this.state = "suspended";
  }
  createGain(): FakeNode {
    return new FakeNode();
  }
  createBufferSource() {
    const node = new FakeNode();
    const playbackRate = new FakeParam();
    const source = {
      buffer: null as { path: string } | null,
      playbackRate,
      connect: (target: FakeNode) => node.connect(target),
      start: () => {
        this.played.push({
          path: source.buffer?.path ?? "",
          gain: gainToSpeakers(node.target, this.destination),
          pitch: playbackRate.value,
        });
      },
    };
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
