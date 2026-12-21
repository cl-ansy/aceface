import { useState } from "react";
import { useAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import {
  DEV_ROUTES,
  forBuild,
  isRouteActive,
  routeSearch,
} from "@/dev/devParams";
import { statsAtom } from "@/scene/dev/statsAtom";
import { DEFAULT_THEME, themeAtom } from "@/styles/theme";
import type { Theme } from "@/styles/theme";

const ROUTES = forBuild(DEV_ROUTES, import.meta.env.DEV);
const GAME_NIGHT: Theme = "game-night";

/** A dev page link reloads the page, so the panel remembers being open for the tab's session. */
const OPEN_KEY = "aceface.devPanelOpen";

/** Links to the dev pages that work in this build and switches for the dev flags, in the bottom-left corner. */
export default function DevPanel() {
  const [open, setOpen] = useState(
    () => window.sessionStorage.getItem(OPEN_KEY) === "true",
  );
  const [statsOn, setStatsOn] = useAtom(statsAtom);
  const [theme, setTheme] = useAtom(themeAtom);
  const search = window.location.search;

  function setPanelOpen(next: boolean) {
    window.sessionStorage.setItem(OPEN_KEY, String(next));
    setOpen(next);
  }

  if (!open) {
    return (
      <Button
        variant="neutral"
        size="xs"
        className="fixed bottom-4 left-4 z-40"
        onClick={() => setPanelOpen(true)}
      >
        Dev
      </Button>
    );
  }

  return (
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
      {ROUTES.length > 1 && (
        <nav aria-label="Dev pages" className="flex flex-col gap-1">
          {ROUTES.map((route) => {
            const active = isRouteActive(search, route);
            return (
              <a
                key={route.label}
                href={`${window.location.pathname}${routeSearch(route)}`}
                aria-current={active ? "page" : undefined}
                className="aria-[current=page]:text-accent
                  focus-visible:focus-ring rounded-control underline
                  underline-offset-4 aria-[current=page]:font-bold
                  aria-[current=page]:no-underline"
              >
                {route.label}
              </a>
            );
          })}
        </nav>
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
            onCheckedChange={(on) => setTheme(on ? GAME_NIGHT : DEFAULT_THEME)}
          />
          <Label htmlFor="dev-toggle-theme">Game night theme</Label>
        </div>
      </div>
    </div>
  );
}
