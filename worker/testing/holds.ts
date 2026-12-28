import { interceptQuery } from "./queries.ts";

export const POLL_MS = 5;
/** Still the real one in a test that fakes it. */
export const setRealTimeout = globalThis.setTimeout;

export type Hold = {
  /** Keeps its caller waiting until the release. */
  readonly wait: () => Promise<void>;
  /** Waits until something is held. */
  readonly held: () => Promise<void>;
  readonly release: () => void;
};

async function poll(isReached: () => boolean): Promise<void> {
  while (!isReached()) {
    await new Promise((resolve) => {
      setRealTimeout(resolve, POLL_MS);
    });
  }
}

/** Each side polls, since workerd won't have the test and a table wait on one promise. */
export function newHold(): Hold {
  let isHeld = false;
  let isReleased = false;
  return {
    wait: () => {
      isHeld = true;
      return poll(() => isReleased);
    },
    held: () => poll(() => isHeld),
    release: () => {
      isReleased = true;
    },
  };
}

/** Keeps the next query like this from Postgres until the release. */
export function holdQuery(sql: RegExp, hold = newHold()): Hold {
  interceptQuery(sql, async (send) => {
    await hold.wait();
    return send();
  });
  return hold;
}

/** Has Postgres carry out the next query like this, and keeps its answer from the table until the release. */
export function holdAnswer(sql: RegExp, hold = newHold()): Hold {
  interceptQuery(sql, async (send) => {
    const answer = await send();
    await hold.wait();
    return answer;
  });
  return hold;
}
