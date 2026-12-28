import { atom } from "jotai";

import type { LookName } from "@/scene/dev/looks/looks";

/** The art direction the blackjack table is drawn in, picked in the dev panel. */
export const lookAtom = atom<LookName>("pack");
