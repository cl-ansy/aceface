import { LoadFailed } from "@/components/LoadFailed";

/** A game whose chunk didn't load, over the canvas as its HUD would be. */
export function GameFailed() {
  return (
    <div className="fixed inset-0 z-10 flex items-center">
      <div className="bg-surface flex w-full justify-center px-4 py-6">
        <LoadFailed />
      </div>
    </div>
  );
}
