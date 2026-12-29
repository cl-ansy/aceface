/** Knows who's listening, so a test can tell whether they've all stopped. */
class CountedTarget extends EventTarget {
  readonly listeners = new Set<unknown>();

  override addEventListener(
    ...args: Parameters<EventTarget["addEventListener"]>
  ): void {
    this.listeners.add(args[1]);
    super.addEventListener(...args);
  }

  override removeEventListener(
    ...args: Parameters<EventTarget["removeEventListener"]>
  ): void {
    this.listeners.delete(args[1]);
    super.removeEventListener(...args);
  }
}

/** A page at this origin, whose player doesn't mind motion. */
export function fakeWindow(origin: string) {
  const { hostname } = new URL(origin);
  const visibilityState: DocumentVisibilityState = "visible";
  const document = Object.assign(new CountedTarget(), { visibilityState });
  const motionQuery = Object.assign(new CountedTarget(), { matches: false });
  const win = Object.assign(new CountedTarget(), {
    document,
    location: { hostname, origin },
    matchMedia: () => motionQuery,
  });
  return {
    win,
    listenerCount: () =>
      win.listeners.size + document.listeners.size + motionQuery.listeners.size,
  };
}
