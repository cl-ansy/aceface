// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { SILENT_SPIN } from "@/scene/roulette/timeline/testing";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import type { Timeline } from "@/scene/roulette/timeline/timeline";
import { useSceneMounted } from "@/scene/common/timeline/useSceneMounted";

afterEach(cleanup);

function Player({ timeline }: { timeline: Timeline }) {
  useSceneMounted(timeline);
  return null;
}

/** A timeline as a table opens, before its scene is there. */
function openedTimeline(): Timeline {
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: SILENT_SPIN,
  });
  timeline.setInstant("noScene", true, 0);
  return timeline;
}

it("plays with motion once the scene is there", () => {
  const timeline = openedTimeline();

  render(<Player timeline={timeline} />);

  expect(timeline.isInstant()).toBe(false);
});

it("lands everything at once when the scene goes", () => {
  const timeline = openedTimeline();
  const { unmount } = render(<Player timeline={timeline} />);

  unmount();

  expect(timeline.isInstant()).toBe(true);
});

it("plays with motion again when the scene comes back", () => {
  const timeline = openedTimeline();
  render(<Player timeline={timeline} />).unmount();

  render(<Player timeline={timeline} />);

  expect(timeline.isInstant()).toBe(false);
});
