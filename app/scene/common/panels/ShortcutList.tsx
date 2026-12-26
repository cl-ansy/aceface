import type { Shortcut } from "@/scene/common/hud/tableKeys";

/** A game's keys, with what each does. */
export function ShortcutList({
  shortcuts,
}: {
  shortcuts: ReadonlyArray<Shortcut>;
}) {
  return (
    <dl className="bar:columns-2 gap-12">
      {shortcuts.map(({ key, label }) => (
        <div
          key={key}
          className="flex break-inside-avoid items-center gap-4 pb-2"
        >
          <dt>
            <kbd
              className="caps text-key-hint bg-line flex h-7 min-w-7
                items-center justify-center px-1"
            >
              {key}
            </kbd>
          </dt>
          <dd>{label}</dd>
        </div>
      ))}
    </dl>
  );
}
