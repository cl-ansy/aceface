import { ui } from "@/scene/ui";

/** Stands in for Stats when its chunk doesn't load, so the table stays up. */
export default function StatsFailed() {
  return (
    <ui.In>
      <div
        role="status"
        className="rounded-control bg-surface text-text absolute top-1/3 left-0
          px-3 py-2 text-sm"
      >
        Stats didn’t load. Refresh the page to try again.
      </div>
    </ui.In>
  );
}
