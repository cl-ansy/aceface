import wordmarkUrl from "/brand/gambaly-wordmark-ivory.svg";

/** The game's name, straight on the scene in the corner across from the wallet. */
export default function Wordmark() {
  return (
    // The shadow holds the letters clear of the felt's print, which a camera at
    // its limits puts behind them. The mask would clip it on the same element.
    <span
      role="img"
      aria-label="Gambaly"
      className="w-24 min-w-0
        [filter:drop-shadow(0_0_1px_#000)_drop-shadow(0_0_3px_#000)]"
    >
      {/* The colors meet at 75.4%, the gap between the wordmark's last A and its L. */}
      <span
        className="from-logo to-logo-gold block h-3.5 bg-linear-to-r
          from-[75.4%] to-[75.4%] mask-contain mask-left mask-no-repeat"
        style={{ maskImage: `url("${wordmarkUrl}")` }}
      />
    </span>
  );
}
