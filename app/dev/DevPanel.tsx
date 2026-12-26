import { Suspense, useState } from "react";
import { useAtom } from "jotai";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { REPLAY_PARAM, ROULETTE_PARAM } from "@/dev/devParams";
import { statsAtom } from "@/scene/dev/statsAtom";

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

const PAGES = [
  { param: REPLAY_PARAM, label: "Replay" },
  { param: ROULETTE_PARAM, label: "Roulette" },
] as const;

/** Switches for the dev flags and links to the dev pages, opened from the table's menu. */
export default function DevPanel() {
  const [open, setOpen] = useAtom(devPanelOpenAtom);
  const [statsOn, setStatsOn] = useAtom(statsAtom);
  const [styleGuideOn, setStyleGuideOn] = useState(false);
  const params = new URLSearchParams(window.location.search);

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
          {PAGES.map(({ param, label }) =>
            params.has(param) ? null : (
              <a
                key={param}
                href={`${window.location.pathname}?${param}`}
                className="focus-visible:focus-ring self-start underline
                  underline-offset-4"
              >
                {label}
              </a>
            ),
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
