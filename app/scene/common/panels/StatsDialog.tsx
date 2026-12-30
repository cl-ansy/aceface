import type { ReactNode } from "react";
import { useAtom } from "jotai";
import { LuChartColumn } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
import { statsDialogAtom } from "@/state/statsDialogAtom";

/** The corner's Stats button, and the sheet it opens with the game's own stats. */
export function StatsDialog({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useAtom(statsDialogAtom);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="icon"
          size="flushIcon"
          className="w-11"
          aria-label="Stats"
        >
          <LuChartColumn aria-hidden className="size-7" />
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Stats</DialogTitle>
        <div
          // A Tab stop, so the arrows can scroll it.
          tabIndex={0}
          role="group"
          aria-label="Stats"
          className="focus-visible:focus-ring -mr-3 min-h-0 overflow-y-auto
            pr-3"
        >
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
