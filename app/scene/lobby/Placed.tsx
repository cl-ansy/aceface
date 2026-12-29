import type { ReactNode } from "react";

import type { Placement } from "@/lib/table";

/** The lobby's own axes, for when no table is at the origin. */
export const LOBBY_ORIGIN: Placement = { x: 0, z: 0, rotationY: 0 };

/** Stands what's in it at a place on the lobby's floor. */
export function Placed({
  place: { x, z, rotationY },
  children,
}: {
  readonly place: Placement;
  readonly children: ReactNode;
}) {
  return (
    <group position={[x, 0, z]} rotation-y={rotationY}>
      {children}
    </group>
  );
}

/**
 * The inverse of `Placed`: moves the lobby so a place in it is at the origin,
 * unturned, where every table is laid out, lit and played.
 */
export function PlacedAtOrigin({
  place: { x, z, rotationY },
  children,
}: {
  readonly place: Placement;
  readonly children: ReactNode;
}) {
  return (
    <group rotation-y={-rotationY}>
      <group position={[-x, 0, -z]}>{children}</group>
    </group>
  );
}
