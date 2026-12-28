import { Suspense, useState } from "react";
import { useAtom, useAtomValue } from "jotai";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { REPLAY_PARAM } from "@/dev/devParams";
import { lookAtom } from "@/scene/dev/lookAtom";
import { LOOK_NAMES, LOOKS } from "@/scene/dev/looks/looks";
import { statsAtom } from "@/scene/dev/statsAtom";
import { currentTableAtom } from "@/state/blackjackAtoms";

import { gameAt } from "../../apiContract.ts";

const PACK_LABEL = "Pack";

/** On the style guide's side, at the foot, where the panel doesn't cover it on a phone. */
function StyleGuideFailed() {
  return (
    <div className="bg-surface fixed right-0 bottom-0 z-30 w-md max-w-full p-5">
      <LoadFailed />
    </div>
  );
}

const StyleGuide = orLoadFailed(
  () => import("@/dev/StyleGuide"),
  StyleGuideFailed,
);

/** The art directions the table can be drawn in. */
function LookPicker() {
  const [look, setLook] = useAtom(lookAtom);

  return (
    <div role="group" aria-label="Look" className="flex flex-wrap gap-2">
      {LOOK_NAMES.map((name) => (
        <Button
          key={name}
          variant={name === look ? "main" : "side"}
          size="side"
          aria-pressed={name === look}
          onClick={() => setLook(name)}
        >
          {LOOKS[name]?.label ?? PACK_LABEL}
        </Button>
      ))}
    </div>
  );
}

/** Switches for the dev flags, the looks and a link to the replay page, opened from the table's menu. */
export default function DevPanel() {
  const [open, setOpen] = useAtom(devPanelOpenAtom);
  const [statsOn, setStatsOn] = useAtom(statsAtom);
  const [styleGuideOn, setStyleGuideOn] = useState(false);
  const params = new URLSearchParams(window.location.search);
  const table = useAtomValue(currentTableAtom);
  // The looks have nothing for roulette's table. A replay is always blackjack.
  const hasLooks = params.has(REPLAY_PARAM) || gameAt(table) === "blackjack";

  return (
    <>
      {open && (
        <div
          className="bg-surface fixed top-12 left-0 z-40 flex w-56 flex-col
            gap-3 p-4 pt-1"
        >
          <div className="flex items-center justify-between">
            <span className="caps text-tab">Dev</span>
            <Button variant="link" size="link" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
          {!params.has(REPLAY_PARAM) && (
            <a
              href={`${window.location.pathname}?${REPLAY_PARAM}`}
              className="focus-visible:focus-ring self-start underline
                underline-offset-4"
            >
              Replay
            </a>
          )}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Switch
                id="dev-toggle-stats"
                checked={statsOn}
                onCheckedChange={setStatsOn}
              />
              <Label htmlFor="dev-toggle-stats">Stats</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="dev-toggle-style-guide"
                checked={styleGuideOn}
                onCheckedChange={setStyleGuideOn}
              />
              <Label htmlFor="dev-toggle-style-guide">Style guide</Label>
            </div>
          </div>
          {hasLooks && <LookPicker />}
        </div>
      )}
      {styleGuideOn && (
        <Suspense fallback={null}>
          <StyleGuide onClose={() => setStyleGuideOn(false)} />
        </Suspense>
      )}
    </>
  );
}
