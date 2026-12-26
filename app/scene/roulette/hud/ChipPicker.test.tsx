import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { createTableRules } from "@aceface/engine/roulette";

import { SEAT_COLORS } from "@/lib/seatColors";
import { ChipPicker } from "@/scene/roulette/hud/ChipPicker";

it("darkens your seat's color on the bar", () => {
  const markup = renderToStaticMarkup(
    <Provider store={createStore()}>
      <ChipPicker rules={createTableRules()} seat={1} />
    </Provider>,
  );

  expect(markup).toContain(
    `color-mix(in srgb, ${SEAT_COLORS[1]} 75%, var(--color-surface))`,
  );
});
