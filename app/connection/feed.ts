type Listener<Value> = (value: Value) => void;

/** Tells listeners what's current as they subscribe, and then every change. */
export type Feed<Value> = {
  /** Never calls the listener before it returns. */
  readonly subscribe: (listener: Listener<Value>) => () => void;
  /** Throws what a listener throws, and the ones after it aren't told. */
  readonly tell: (value: Value) => void;
  readonly close: () => void;
};

/** `current` is null while there's nothing to tell a new listener. */
export function createFeed<Value>(current: () => Value | null): Feed<Value> {
  const listeners = new Set<Listener<Value>>();
  let isClosed = false;

  return {
    subscribe(listener) {
      let isSubscribed = true;
      queueMicrotask(() => {
        if (!isSubscribed || isClosed) {
          return;
        }
        // Not before the microtask, or a change could reach it ahead of what's current.
        listeners.add(listener);
        const value = current();
        if (value !== null) {
          listener(value);
        }
      });
      return () => {
        isSubscribed = false;
        listeners.delete(listener);
      };
    },
    tell(value) {
      for (const listener of listeners) {
        listener(value);
      }
    },
    close() {
      isClosed = true;
      listeners.clear();
    },
  };
}
