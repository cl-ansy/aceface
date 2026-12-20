import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import {
  DEV_ROUTES,
  DEV_TOGGLES,
  forBuild,
  isRouteActive,
  isToggleOn,
  routeSearch,
  toggleSearch,
} from "@/dev/devParams";

const ROUTES = forBuild(DEV_ROUTES, import.meta.env.DEV);
const TOGGLES = forBuild(DEV_TOGGLES, import.meta.env.DEV);

/** Every switch reloads the page, so the panel remembers being open for the tab's session. */
const OPEN_KEY = "aceface.devPanelOpen";

function go(search: string): void {
  window.location.assign(`${window.location.pathname}${search}`);
}

/** Links to the dev pages and switches for the dev flags that work in this build, in the bottom-left corner. */
export default function DevPanel() {
  const [open, setOpen] = useState(
    () => window.sessionStorage.getItem(OPEN_KEY) === "true",
  );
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
                href={`${window.location.pathname}${routeSearch(search, route)}`}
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
        {TOGGLES.map((toggle) => {
          const id = `dev-toggle-${toggle.param}`;
          return (
            <div key={toggle.label} className="flex items-center gap-2">
              <Switch
                id={id}
                checked={isToggleOn(search, toggle)}
                onCheckedChange={(on) => go(toggleSearch(search, toggle, on))}
              />
              <Label htmlFor={id}>{toggle.label}</Label>
            </div>
          );
        })}
      </div>
    </div>
  );
}
