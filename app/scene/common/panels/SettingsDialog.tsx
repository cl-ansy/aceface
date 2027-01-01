import { useId } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { useAtom } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { MUTE_KEY } from "@/scene/common/hud/tableKeys";
import {
  effectsVolumeAtom,
  isSoundMutedAtom,
  MAX_VOLUME,
} from "@/state/soundSettings";

/** What this browser keeps about the game, opened from a table's menu. */
export function SettingsDialog({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  const [isMuted, setMuted] = useAtom(isSoundMutedAtom);
  const [volume, setVolume] = useAtom(effectsVolumeAtom);
  const openerFocus = useOpenerFocus(isOpen);
  const soundId = useId();
  const volumeId = useId();
  const sliderFill: CSSProperties & Record<`--${string}`, number> = {
    "--slider-fraction": volume / MAX_VOLUME,
  };

  // The table's keys are off while a dialog is open.
  function onKeyDown(event: KeyboardEvent) {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }
    if (event.key.toUpperCase() === MUTE_KEY) {
      event.preventDefault();
      setMuted((wasMuted) => !wasMuted);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        onKeyDown={onKeyDown}
        {...openerFocus}
      >
        <DialogTitle>Settings</DialogTitle>
        <div className="grid grid-cols-[max-content_minmax(0,1fr)]">
          <Label htmlFor={soundId} className="flex min-h-12 items-center pr-4">
            Sound
          </Label>
          <div className="flex items-center gap-3">
            <Switch
              id={soundId}
              // As tall a tap area as the row.
              className="relative before:absolute before:inset-x-0
                before:-inset-y-3"
              checked={!isMuted}
              onCheckedChange={(isOn) => setMuted(!isOn)}
              aria-keyshortcuts={MUTE_KEY}
            />
            <span
              aria-hidden
              className="caps text-key-hint pointer-fine:bar:block hidden"
            >
              {MUTE_KEY}
            </span>
          </div>
          <Label htmlFor={volumeId} className="flex min-h-12 items-center pr-4">
            Effects volume
          </Label>
          <div className="flex items-center gap-3">
            <input
              id={volumeId}
              type="range"
              min={0}
              max={MAX_VOLUME}
              value={volume}
              className="slider focus-visible:focus-ring h-12 min-w-0 flex-1"
              style={sliderFill}
              onChange={(event) => setVolume(Number(event.target.value))}
            />
            {/* The slider says its value itself. */}
            <span aria-hidden className="caps text-heading w-8 text-right">
              {volume}
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
