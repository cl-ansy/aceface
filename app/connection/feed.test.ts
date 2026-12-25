import { describe, expect, it, vi } from "vitest";

import { createFeed } from "@/connection/feed";

const flushMicrotasks = () => Promise.resolve();

/** A feed whose current value is the last one `change` told. */
function changingFeed(first: string | null) {
  let current = first;
  const feed = createFeed<string>(() => current);
  function change(value: string): void {
    current = value;
    feed.tell(value);
  }
  return { feed, change };
}

describe("createFeed", () => {
  it("tells a late subscriber what's current", async () => {
    const { feed, change } = changingFeed("first");
    const heard: Array<string> = [];
    change("second");

    feed.subscribe((value) => heard.push(value));
    await flushMicrotasks();

    expect(heard).toEqual(["second"]);
  });

  it("tells a subscriber nothing while nothing is current", async () => {
    const { feed } = changingFeed(null);
    const listener = vi.fn();

    feed.subscribe(listener);
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });

  it("tells what's current before a change made in the same turn", async () => {
    const { feed, change } = changingFeed("first");
    const heard: Array<string> = [];
    queueMicrotask(() => {
      change("second");
    });

    feed.subscribe((value) => heard.push(value));
    await flushMicrotasks();

    expect(heard).toEqual(["second"]);
  });

  it("never calls a subscriber before subscribe returns", () => {
    const { feed } = changingFeed("first");
    const listener = vi.fn();

    feed.subscribe(listener);

    expect(listener).not.toHaveBeenCalled();
  });

  it("tells nothing to a listener that unsubscribed before its first delivery", async () => {
    const { feed, change } = changingFeed("first");
    const listener = vi.fn();
    const unsubscribe = feed.subscribe(listener);

    unsubscribe();
    await flushMicrotasks();
    change("second");

    expect(listener).not.toHaveBeenCalled();
  });

  it("tells nothing more to a listener that unsubscribed after a delivery", async () => {
    const { feed, change } = changingFeed("first");
    const listener = vi.fn();
    const unsubscribe = feed.subscribe(listener);
    await flushMicrotasks();

    unsubscribe();
    change("second");

    expect(listener).toHaveBeenCalledExactlyOnceWith("first");
  });

  it("skips a listener that an earlier one unsubscribes during a delivery", async () => {
    const { feed, change } = changingFeed(null);
    const second = vi.fn();
    feed.subscribe(() => {
      unsubscribeSecond();
    });
    const unsubscribeSecond = feed.subscribe(second);
    await flushMicrotasks();

    change("changed");

    expect(second).not.toHaveBeenCalled();
  });

  it("still tells the rest when a listener unsubscribes itself during a delivery", async () => {
    const { feed, change } = changingFeed(null);
    const second = vi.fn();
    const unsubscribeFirst = feed.subscribe(() => {
      unsubscribeFirst();
    });
    feed.subscribe(second);
    await flushMicrotasks();

    change("changed");

    expect(second).toHaveBeenCalledOnce();
  });

  it("passes on what a listener throws to whoever told it", async () => {
    const { feed, change } = changingFeed(null);
    const bug = new Error("A bug in a listener");
    feed.subscribe(() => {
      throw bug;
    });
    await flushMicrotasks();

    expect(() => {
      change("changed");
    }).toThrow(bug);
  });

  it("tells nothing after close", async () => {
    const { feed, change } = changingFeed(null);
    const listener = vi.fn();
    feed.subscribe(listener);
    await flushMicrotasks();

    feed.close();
    change("changed");

    expect(listener).not.toHaveBeenCalled();
  });

  it("tells nothing to a listener that subscribed after close", async () => {
    const { feed, change } = changingFeed("first");
    const listener = vi.fn();
    feed.close();

    feed.subscribe(listener);
    await flushMicrotasks();
    change("second");

    expect(listener).not.toHaveBeenCalled();
  });
});
