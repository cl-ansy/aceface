import { LoadFailed } from "@/components/LoadFailed";

/** A game whose chunk didn't load. There's nothing else on the page. */
export function GameFailed() {
  return (
    <div className="flex h-full items-center">
      <div className="bg-surface flex w-full justify-center px-4 py-6">
        <LoadFailed />
      </div>
    </div>
  );
}
