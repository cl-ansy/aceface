import { lazy, Suspense, useState } from "react";
import { useAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { REPLAY_PARAM } from "@/dev/devParams";
import { statsAtom } from "@/scene/dev/statsAtom";
import { DEFAULT_THEME, themeAtom } from "@/styles/theme";
import type { Theme } from "@/styles/theme";

const GAME_NIGHT: Theme = "game-night";

const StyleGuide = import.meta.env.DEV
  ? lazy(() => import("@/dev/StyleGuide"))
  : null;

/** The replay link reloads the page, so the panel remembers being open for the tab's session. */
const OPEN_KEY = "aceface.devPanelOpen";

/** Switches for the dev flags, and in dev the replay link, in the bottom-left corner. */
export default function DevPanel() {
  const [open, setOpen] = useState(
    () => window.sessionStorage.getItem(OPEN_KEY) === "true",
  );
  const [statsOn, setStatsOn] = useAtom(statsAtom);
  const [theme, setTheme] = useAtom(themeAtom);
  const [styleGuideOn, setStyleGuideOn] = useState(false);
  const onReplay = new URLSearchParams(window.location.search).has(
    REPLAY_PARAM,
  );

  function setPanelOpen(next: boolean) {
    window.sessionStorage.setItem(OPEN_KEY, String(next));
    setOpen(next);
  }

  return (
    <>
      {open ? (
        <div
          className="rounded-panel border-panel bg-surface shadow-panel fixed
            bottom-4 left-4 z-40 flex w-56 flex-col gap-3 p-3 text-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold">Dev</span>
            <Button
              variant="link"
              size="inline"
              onClick={() => setPanelOpen(false)}
            >
              Close
            </Button>
          </div>
          {import.meta.env.DEV && !onReplay && (
            <a
              href={`${window.location.pathname}?${REPLAY_PARAM}`}
              className="focus-visible:focus-ring rounded-control self-start
                underline underline-offset-4"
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
                id="dev-toggle-theme"
                checked={theme === GAME_NIGHT}
                onCheckedChange={(on) =>
                  setTheme(on ? GAME_NIGHT : DEFAULT_THEME)
                }
              />
              <Label htmlFor="dev-toggle-theme">Game night theme</Label>
            </div>
            {StyleGuide && (
              <div className="flex items-center gap-2">
                <Switch
                  id="dev-toggle-style-guide"
                  checked={styleGuideOn}
                  onCheckedChange={setStyleGuideOn}
                />
                <Label htmlFor="dev-toggle-style-guide">Style guide</Label>
              </div>
            )}
          </div>
        </div>
      ) : (
        <Button
          variant="neutral"
          size="xs"
          className="fixed bottom-4 left-4 z-40"
          onClick={() => setPanelOpen(true)}
        >
          Dev
        </Button>
      )}
      {StyleGuide && styleGuideOn && (
        <Suspense fallback={null}>
          <StyleGuide />
        </Suspense>
      )}
    </>
  );
}
