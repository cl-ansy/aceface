import wordmarkUrl from "/brand/gambaly-wordmark-ivory.svg";

import { cn } from "@/lib/utils";

/** The game's name, straight on the scene in the corner across from the wallet. */
export default function Wordmark({
  isDark = false,
}: {
  /** For a scene that's pale behind it. */
  readonly isDark?: boolean;
}) {
  return (
    // With a debt the corner can leave a narrow phone no room for it. Then it
    // wraps to a line that's cut off, rather than shrinking to a dot.
    <div
      className="flex h-[calc(3rem+env(safe-area-inset-top))] min-w-0 flex-1
        flex-wrap content-start overflow-hidden pt-[env(safe-area-inset-top)]
        pl-[env(safe-area-inset-left)]"
    >
      <span className="h-12 w-0" />
      {/* The colors meet at 75.4%, the gap between the wordmark's last A and its L. */}
      <span
        role="img"
        aria-label="Gambaly"
        className={cn(
          `bar:h-4 bar:max-w-27.5 m-4 h-3.5 max-w-24 grow basis-16
          bg-linear-to-r from-[75.4%] to-[75.4%] mask-contain mask-left
          mask-no-repeat`,
          isDark ? "from-surface to-key-main" : "from-text to-accent",
        )}
        style={{ maskImage: `url("${wordmarkUrl}")` }}
      />
    </div>
  );
}
