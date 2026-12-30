import { useState } from "react";
import { useAtomValue, useStore } from "jotai";

import type { SeatNumber } from "@aceface/engine/blackjack";

import { seatHomeAzimuth } from "@/scene/blackjack/badges/anchors";
import type { CameraHome } from "@/scene/common/cameras/orbit";
import { nearestEmptySeatAtom, yourSeatAtom } from "@/state/blackjackAtoms";

type SeatHome = {
  readonly yourSeat: SeatNumber | null | undefined;
  readonly home: CameraHome | undefined;
};

const NOT_KNOWN: SeatHome = { yourSeat: undefined, home: undefined };

/** Where the camera starts: at your seat, or with none at the empty one nearest the middle. It's picked only as you arrive, sit and leave, or the view would swing as others come and go. */
export function useSeatHome(): CameraHome | undefined {
  const store = useStore();
  const yourSeat = useAtomValue(yourSeatAtom);
  const [picked, setPicked] = useState(NOT_KNOWN);
  if (picked.yourSeat !== yourSeat) {
    const seat = yourSeat ?? store.get(nearestEmptySeatAtom);
    setPicked({
      yourSeat,
      home: seat === null ? undefined : { azimuth: seatHomeAzimuth(seat) },
    });
  }
  return picked.home;
}
