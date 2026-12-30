import wordmarkUrl from "/brand/gambaly-wordmark-ivory.svg";

/** The game's name, straight on the scene after the menu, or in the corner itself when there's no menu. */
export default function Wordmark() {
  return (
    // With a debt the corner can leave a narrow phone no room for it. Then it
    // wraps to a line that's cut off, rather than shrinking to a dot.
    <div
      className="flex h-[calc(3rem+env(safe-area-inset-top))] min-w-0 flex-1
        flex-wrap content-start overflow-hidden pt-[env(safe-area-inset-top)]
        first:pl-[calc(1rem+env(safe-area-inset-left))]"
    >
      <span className="h-12 w-0" />
      {/* The colors meet at 75.4%, the gap between the wordmark's last A and its L. */}
      <span
        role="img"
        aria-label="Gambaly"
        className="from-text to-accent bar:h-4 bar:max-w-27.5 my-4 mr-4 h-3.5
          max-w-24 grow basis-16 bg-linear-to-r from-[75.4%] to-[75.4%]
          mask-contain mask-left mask-no-repeat"
        style={{ maskImage: `url("${wordmarkUrl}")` }}
      />
    </div>
  );
}
