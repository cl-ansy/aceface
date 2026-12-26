import { useAtomValue } from "jotai";

import { announcementAtom } from "@/state/table";

/** Read out by screen readers as each event lands. */
export function Announcement() {
  const message = useAtomValue(announcementAtom);
  return (
    <div role="status" aria-live="polite" className="sr-only">
      {/* A new node for each line, so a repeated line still changes the region. */}
      {message && <span key={message.id}>{message.text}</span>}
    </div>
  );
}
