import type { ComponentType } from "react";

import { Button } from "@/components/ui/Button";

/** Stands in for a part of the page whose chunk didn't load. */
export function LoadFailed() {
  return (
    <div role="alert" className="flex items-center justify-between gap-3">
      <p className="text-text-muted text-sm">
        This didn’t load. Refresh the page to try again.
      </p>
      <Button className="shrink-0" onClick={() => location.reload()}>
        Refresh
      </Button>
    </div>
  );
}

/**
 * For `lazy`. A deploy replaces a chunk's file, so a page opened before it
 * can't load the chunk, and a `lazy` that rejects takes the table down.
 */
export function orLoadFailed<Props>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  Failed: ComponentType<Props> = LoadFailed,
): () => Promise<{ default: ComponentType<Props> }> {
  return () => load().catch(() => ({ default: Failed }));
}
