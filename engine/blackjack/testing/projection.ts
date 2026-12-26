import type { PublicView } from "../project.ts";

/**
 * Taking or declining insurance emits nothing (rules.md section 13), so
 * while the window is open the events can't show an answer or the stake
 * it took. Both sides compare with every offer pending and every stake back
 * in its balance.
 */
export function comparableView(view: PublicView): PublicView {
  const { round } = view;
  if (view.phase !== "insurance" || round === null) {
    return view;
  }
  const seats = { ...view.seats };
  for (const offer of round.insurance) {
    const seatView = seats[offer.seat];
    if (
      offer.kind === "insurance" &&
      offer.answer === "taken" &&
      seatView &&
      !round.departedSeats.includes(offer.seat)
    ) {
      seats[offer.seat] = {
        ...seatView,
        balanceCents: seatView.balanceCents + offer.amountCents,
      };
    }
  }
  return {
    ...view,
    seats,
    round: {
      ...round,
      insurance: round.insurance.map((offer) => ({
        ...offer,
        answer: "pending",
      })),
    },
  };
}
