// oxlint-disable-next-line no-restricted-imports -- the one place that wraps it
import { lazy } from "react";
import type { ComponentType, LazyExoticComponent } from "react";

import { Button } from "@/components/ui/Button";

/** Stands in for a part of the page whose chunk didn't load. */
export function LoadFailed() {
  return (
    <div role="alert" className="mt-2 flex items-center justify-between gap-4">
      <p>This didn’t load. Refresh the page to try again.</p>
      <Button size="side" onClick={() => location.reload()}>
        Refresh
      </Button>
    </div>
  );
}

/**
 * A `lazy` part of the page, or `Failed` in its place. A deploy replaces a
 * chunk's file, so a page opened before it can't load the chunk, and a `lazy`
 * that rejects takes the table down.
 */
export function orLoadFailed<Props>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  Failed: ComponentType<Props> = LoadFailed,
): LazyExoticComponent<ComponentType<Props>> {
  return lazy(() => load().catch(() => ({ default: Failed })));
}
