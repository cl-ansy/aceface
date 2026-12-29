import type { PrimitiveAtom, Store } from "jotai";

import { LINK_NOTICE_DELAY_MS } from "@/state/table";
import type { LinkNotice } from "@/state/table";

/** Says that a link is missing once it has been for LINK_NOTICE_DELAY_MS. */
export function createLinkNotice(
  store: Store,
  noticeAtom: PrimitiveAtom<LinkNotice | null>,
): {
  readonly show: (status: LinkNotice) => void;
  readonly hide: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    show(status) {
      // Counted from the first moment without a link, however many tries it takes.
      timer ??= setTimeout(
        () => store.set(noticeAtom, status),
        LINK_NOTICE_DELAY_MS,
      );
    },
    hide() {
      clearTimeout(timer);
      timer = undefined;
      store.set(noticeAtom, null);
    },
  };
}
