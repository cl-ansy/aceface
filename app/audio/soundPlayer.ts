/*
 * The only code that touches Web Audio. Whatever fails here is silence: nothing
 * throws, and nothing waits on a sound.
 */

import { SOUND_FILES } from "@/audio/sounds";

export type SoundOptions = {
  readonly gain?: number;
  /** The playback rate, so 2 is an octave up and takes half as long. */
  readonly pitch?: number;
  /** Whether `stop` can end it. It also ends for good once the page's sound is suspended or interrupted, where any other goes on from there later. */
  readonly isStoppable?: boolean;
};

export type SoundPlayer<Name extends string> = {
  /** Plays the sound's next variation, or nothing if it can't play right now. */
  play(name: Name, options?: SoundOptions): void;
  /** Ends every stoppable sound of this name that's playing, if any is. */
  stop(name: Name): void;
  /** Fetches every file, the first time it's called. */
  load(): void;
  /** Call it from a pointer or key event, since a browser starts audio only after one. */
  resume(): void;
  suspend(): void;
  setEffectsGain(gain: number): void;
};

type Output = {
  readonly context: AudioContext;
  readonly effects: GainNode;
};

type Variations = {
  readonly buffers: Array<AudioBuffer>;
  lastPlayed: number;
};

type StoppableSound = {
  readonly name: string;
  readonly source: AudioBufferSourceNode;
  readonly level: GainNode;
};

const NONE_PLAYED = -1;
/** So a stopped sound doesn't click. A browser renders about 10 ms at a time, and a shorter fade can be over before it hears of it. */
const STOP_FADE_SECONDS = 0.03;

function report(message: string, error: unknown): void {
  // oxlint-disable-next-line no-console -- a silent table says nothing of why
  console.error(message, error);
}

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`${path}: ${response.status}`);
  }
  return response.arrayBuffer();
}

/** `files` has each sound's variations, as the paths to fetch them from. */
export function createSoundPlayer<Name extends string>(
  files: Readonly<Record<Name, ReadonlyArray<string>>>,
): SoundPlayer<Name> {
  const loaded = new Map<string, Variations>();
  const stoppable = new Set<StoppableSound>();
  let markOpened: ((context: AudioContext) => void) | undefined;
  const opened = new Promise<AudioContext>((resolve) => {
    markOpened = resolve;
  });
  let output: Output | null = null;
  let hasFailedToOpen = false;
  let hasLoaded = false;
  let isSuspended = false;
  let effectsGain = 1;

  /** With no fade, which a context that isn't running would play once it resumes. */
  function cutStoppable(): void {
    for (const { source } of stoppable) {
      source.stop();
    }
    stoppable.clear();
  }

  function open(): Output | null {
    if (hasFailedToOpen) {
      return null;
    }
    try {
      const context = new AudioContext();
      const effects = context.createGain();
      effects.gain.value = effectsGain;
      effects.connect(context.destination);
      // iOS can interrupt the sound without the page asking.
      context.addEventListener("statechange", () => {
        if (context.state !== "running") {
          cutStoppable();
        }
      });
      markOpened?.(context);
      return { context, effects };
    } catch (error) {
      hasFailedToOpen = true;
      report("This browser can't play sounds", error);
      return null;
    }
  }

  async function loadFile(name: string, path: string): Promise<void> {
    try {
      // A context made before the player's first gesture logs a warning, so the bytes wait for one.
      const [bytes, context] = await Promise.all([fetchBytes(path), opened]);
      const buffer = await context.decodeAudioData(bytes);
      const variations = loaded.get(name);
      if (variations === undefined) {
        loaded.set(name, { buffers: [buffer], lastPlayed: NONE_PLAYED });
      } else {
        variations.buffers.push(buffer);
      }
    } catch (error) {
      report(`The sound ${path} didn't load`, error);
    }
  }

  return {
    play(name, { gain = 1, pitch = 1, isStoppable = false } = {}) {
      // A source started on a suspended context waits, and they'd all play at once when it resumes. The context still says it's running for a moment after it's told to suspend.
      if (isSuspended || output?.context.state !== "running") {
        return;
      }
      const variations = loaded.get(name);
      if (variations === undefined) {
        return;
      }
      const { context, effects } = output;
      const next = (variations.lastPlayed + 1) % variations.buffers.length;
      variations.lastPlayed = next;
      try {
        const source = context.createBufferSource();
        source.buffer = variations.buffers[next] ?? null;
        source.playbackRate.value = pitch;
        const level = context.createGain();
        level.gain.value = gain;
        source.connect(level).connect(effects);
        source.start();
        if (isStoppable) {
          const sound = { name, source, level };
          stoppable.add(sound);
          source.addEventListener("ended", () => stoppable.delete(sound));
        }
      } catch (error) {
        report(`The sound ${name} didn't play`, error);
      }
    },

    stop(name) {
      if (output === null) {
        return;
      }
      const now = output.context.currentTime;
      const silentAt = now + STOP_FADE_SECONDS;
      for (const { source, level } of [...stoppable].filter(
        (sound) => sound.name === name,
      )) {
        level.gain.setValueAtTime(level.gain.value, now);
        level.gain.linearRampToValueAtTime(0, silentAt);
        source.stop(silentAt);
      }
    },

    load() {
      if (hasLoaded) {
        return;
      }
      hasLoaded = true;
      for (const [name, paths] of Object.entries<ReadonlyArray<string>>(
        files,
      )) {
        for (const path of paths) {
          void loadFile(name, path);
        }
      }
    },

    resume() {
      isSuspended = false;
      output ??= open();
      if (output !== null) {
        // Even while it says it's running, since a suspend takes a moment to show. If this fails, the next gesture tries again.
        output.context.resume().catch(() => undefined);
      }
    },

    suspend() {
      isSuspended = true;
      cutStoppable();
      output?.context.suspend().catch(() => undefined);
    },

    setEffectsGain(gain) {
      effectsGain = gain;
      if (output !== null) {
        output.effects.gain.value = gain;
      }
    },
  };
}

/** The page's one player. */
export const soundPlayer = createSoundPlayer(SOUND_FILES);
