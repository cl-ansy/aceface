import { Suspense, useState } from "react";
import { useAtom } from "jotai";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { DEV_PARAM, REPLAY_PARAM } from "@/dev/devParams";
import {
  DEFAULT_LAMP_BRIGHTNESS,
  lampBrightnessAtom,
} from "@/scene/common/lighting/lampLevel";
import { statsAtom } from "@/scene/dev/statsAtom";

const LAMP_BRIGHTNESS_ID = "dev-lamp-brightness";
const MAX_LAMP_BRIGHTNESS = 3;
const LAMP_BRIGHTNESS_STEP = 0.05;

/** Turns every lamp in the room up or down, in the lobby and at a table. */
function LampBrightness() {
  const [brightness, setBrightness] = useAtom(lampBrightnessAtom);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={LAMP_BRIGHTNESS_ID}>Lamp brightness</Label>
        <output htmlFor={LAMP_BRIGHTNESS_ID} className="tabular-nums">
          {brightness.toFixed(2)}
        </output>
      </div>
      <input
        id={LAMP_BRIGHTNESS_ID}
        type="range"
        min={0}
        max={MAX_LAMP_BRIGHTNESS}
        step={LAMP_BRIGHTNESS_STEP}
        value={brightness}
        className="accent-accent focus-visible:focus-ring w-full"
        onChange={(event) => setBrightness(Number(event.target.value))}
      />
      <Button
        className="self-start"
        variant="link"
        size="link"
        onClick={() => setBrightness(DEFAULT_LAMP_BRIGHTNESS)}
      >
        Reset lamps
      </Button>
    </div>
  );
}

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

/** Switches for the dev flags and a link to the replay page, opened by `?dev`. */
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
          {!params.has(REPLAY_PARAM) && (
            <a
              href={`${window.location.pathname}?${REPLAY_PARAM}&${DEV_PARAM}`}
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
          <LampBrightness />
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
