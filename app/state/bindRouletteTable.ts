import type { Store } from "jotai";

import type {
  Bets,
  ClientEvent,
  PlayerAction,
  RoundSummary,
  SeatNumber,
} from "@aceface/engine/roulette";

import { soundPlayer } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import type {
  RouletteTypes,
  ServerMessage,
  TableConnection,
} from "@/connection/roulette";
import { announcement } from "@/scene/roulette/announce";
import {
  isSameRound,
  isSameSummary,
} from "@/scene/common/timeline/resultsHold";
import {
  OTHER_SEATS_GAIN,
  SOUND_GAP_MS,
} from "@/scene/common/timeline/soundCues";
import type { LandedEvent, Timeline } from "@/scene/roulette/timeline/timeline";
import { WATCH_LANDED_MS } from "@/scene/roulette/timeline/timing";
import { betsDialogAtom } from "@/state/betsDialogAtom";
import { bindTable } from "@/state/bindTable";
import type { GameBinding, GameSession } from "@/state/bindTable";
import { countSecondsLeft } from "@/state/countSecondsLeft";
import { isTableShownAtom } from "@/state/lobbyScene";
import { playersDialogAtom } from "@/state/playersDialogAtom";
import {
  displayedRouletteViewAtom,
  isWatchingWheelAtom,
  lastRoundSeatAtom,
  latestRouletteViewAtom,
  ROULETTE_GAME_ATOMS,
  rouletteTimelineAtom,
  seatStakeCents,
  spinSeqAtom,
  viewChoiceAtom,
} from "@/state/rouletteAtoms";
import {
  betHistoryAtom,
  draftBetsAtom,
  focusedSpotAtom,
  isDraftLateAtom,
  isSameBets,
  pointerSpotAtom,
  wantsLeaveAtom,
  wantsSpinAtom,
} from "@/state/rouletteBets";
import { createBetSender } from "@/state/rouletteBetSender";
import {
  rouletteCountdownAtom,
  rouletteSecondsLeftAtom,
  rouletteTimeWarningAtom,
} from "@/state/rouletteCountdown";
import { askedSeatsAtom, askForSeatAtom } from "@/state/rouletteSeats";
import {
  addSpin,
  NO_ROULETTE_STATS,
  rouletteStatsAtom,
} from "@/state/rouletteStats";
import type { SeatHistory } from "@/state/seatHistory";
import type { SentMessage } from "@/state/sending";
import { spinHistoryDialogAtom } from "@/state/spinHistoryDialogAtom";
import { announcementAtom } from "@/state/table";

/** What each action does first, by the event that shows the table took it. */
const ANSWERS: Readonly<Record<PlayerAction["type"], ClientEvent["type"]>> = {
  setBets: "betsSet",
  ready: "seatReady",
  leave: "seatLeft",
};

/** The seat an event is about, or null for one about the whole table. */
function seatOf(event: ClientEvent): SeatNumber | null {
  return "seat" in event ? event.seat : null;
}

/** Whether a message settles what you sent, as blackjack's does in yourEvents.ts. */
function isAnswered(
  sent: SentMessage<RouletteTypes>,
  message: ServerMessage,
): boolean {
  if (message.kind !== "update") {
    return true;
  }
  if (sent.kind === "sit") {
    return message.view.you !== null;
  }
  const first = message.events.find((event) => seatOf(event) === sent.seat);
  return first?.type === ANSWERS[sent.action.type];
}

/** The last event about a seat of yours or the whole table, so your controls wait for the ball and never for another player's bet. */
function lastAwaitedSeq(
  events: ReadonlyArray<ClientEvent>,
  yourSeats: ReadonlyArray<SeatNumber>,
): number | null {
  if (yourSeats.length === 0) {
    return null;
  }
  const last = events.findLast((event) => {
    const seat = seatOf(event);
    return seat === null || yourSeats.includes(seat);
  });
  return last?.seq ?? null;
}

type SeatAt = (seq: number) => SeatNumber | null;

/** The sound of how the last round that landed went for you, or null with no bet in it. */
function resultSound(
  landed: ReadonlyArray<LandedEvent>,
  seatAt: SeatAt,
): SoundName | null {
  const event = landed
    .map((each) => each.event)
    .findLast((each) => each.type === "roundEnded");
  const seat = event && seatAt(event.seq);
  const yours = event?.summary.seats.find((each) => each.seat === seat);
  if (yours === undefined) {
    return null;
  }
  if (yours.netCents === 0) {
    return "result-push";
  }
  return yours.netCents > 0 ? "result-win" : "result-lose";
}

function haveOthersBet(
  landed: ReadonlyArray<LandedEvent>,
  seatAt: SeatAt,
): boolean {
  return landed.some(
    ({ event }) => event.type === "betsSet" && event.seat !== seatAt(event.seq),
  );
}

function reset(store: Store): void {
  store.set(rouletteTimelineAtom, null);
  store.set(latestRouletteViewAtom, null);
  store.set(displayedRouletteViewAtom, null);
  store.set(lastRoundSeatAtom, null);
  store.set(rouletteStatsAtom, NO_ROULETTE_STATS);
  store.set(isWatchingWheelAtom, false);
  store.set(viewChoiceAtom, null);
  store.set(draftBetsAtom, null);
  store.set(betHistoryAtom, []);
  store.set(wantsSpinAtom, false);
  store.set(wantsLeaveAtom, false);
  store.set(spinSeqAtom, 0);
  store.set(isDraftLateAtom, false);
  store.set(pointerSpotAtom, null);
  store.set(focusedSpotAtom, null);
  store.set(rouletteSecondsLeftAtom, null);
  store.set(rouletteTimeWarningAtom, null);
  store.set(askedSeatsAtom, []);
  store.set(betsDialogAtom, false);
  store.set(playersDialogAtom, false);
  store.set(spinHistoryDialogAtom, false);
}

/** Sends your bets, finds you a seat, and keeps the countdown, what's announced and where the camera looks for one connection. */
function startSession(
  store: Store,
  timeline: Timeline,
  seatHistory: SeatHistory<RouletteTypes>,
): GameSession<RouletteTypes> {
  store.set(rouletteTimelineAtom, timeline);
  const betSender = createBetSender(store);
  const stopCounting = countSecondsLeft(store, {
    countdown: rouletteCountdownAtom,
    secondsLeft: rouletteSecondsLeftAtom,
    timeWarning: rouletteTimeWarningAtom,
  });
  // The last round the scene has shown. The view loses it once it's cleared, or as bets lock.
  let lastRoundShown: {
    readonly summary: RoundSummary;
    readonly endedAt: number | null;
  } | null = null;
  // What you had down as bets last locked, as of the last snapshot.
  let snapshotBets: Bets | null = null;
  let watchTimer: ReturnType<typeof setTimeout> | null = null;
  const seatAt = (seq: number) => seatHistory.seatAt(seq);
  let othersChipsHeardAt = Number.NEGATIVE_INFINITY;

  /** Your own chips sound as you put them down. */
  function soundLanded(landed: ReadonlyArray<LandedEvent>): void {
    const result = resultSound(landed, seatAt);
    if (result !== null) {
      soundPlayer.play(result);
    }
    const now = performance.now();
    if (
      haveOthersBet(landed, seatAt) &&
      now - othersChipsHeardAt >= SOUND_GAP_MS
    ) {
      othersChipsHeardAt = now;
      soundPlayer.play("chip-land", { gain: OTHER_SEATS_GAIN });
    }
  }

  function stopWatchTimer(): void {
    if (watchTimer !== null) {
      clearTimeout(watchTimer);
      watchTimer = null;
    }
  }

  // Choosing the layout ends the watch.
  const stopFollowingWatch = store.sub(isWatchingWheelAtom, () => {
    if (!store.get(isWatchingWheelAtom)) {
      stopWatchTimer();
    }
  });

  /** You watch a rolling ball until a moment after it lands, or until it lands if you've chosen the layout. */
  function followBall(isRolling: boolean): void {
    if (isRolling) {
      stopWatchTimer();
      store.set(isWatchingWheelAtom, true);
    } else if (store.get(viewChoiceAtom) === "layout") {
      store.set(isWatchingWheelAtom, false);
    } else if (store.get(isWatchingWheelAtom)) {
      watchTimer ??= setTimeout(() => {
        watchTimer = null;
        store.set(isWatchingWheelAtom, false);
      }, WATCH_LANDED_MS);
    }
  }

  return {
    received(message) {
      if (message.kind === "snapshot") {
        const { lastRound, ballLandsAt, you } = message.view;
        snapshotBets = you?.seats[0]?.lastBets ?? null;
        // A spin can go just as the one before did, and be from someone else in the seat.
        if (
          lastRoundShown !== null &&
          !isSameRound(lastRoundShown, {
            summary: lastRound,
            endedAt: ballLandsAt,
          })
        ) {
          lastRoundShown = null;
        }
      } else if (
        message.kind === "update" &&
        !timeline.isInstant() &&
        message.events.some(({ type }) => type === "betsLocked")
      ) {
        // The list shows by itself while the ball rolls. With no motion it never does, so the sheet stays.
        store.set(betsDialogAtom, false);
      }
      betSender.received(message);
    },
    landed(view, landed) {
      betSender.landed(landed.map(({ event }) => event));
      const { round, lastRound, ballLandsAt } = view;
      followBall(round !== null);
      const hasLanded = (type: ClientEvent["type"]) =>
        landed.some(({ event }) => event.type === type);
      // A window that closes with no bets locks them too, and nothing spins.
      if (
        hasLanded("betsLocked") &&
        (round !== null || hasLanded("roundEnded"))
      ) {
        store.set(viewChoiceAtom, null);
      }
      for (const { event } of landed) {
        if (event.type === "roundEnded") {
          lastRoundShown = {
            summary: event.summary,
            endedAt: event.ballLandsAt,
          };
          const seat = seatHistory.seatAt(event.seq);
          store.set(lastRoundSeatAtom, seat);
          store.set(rouletteStatsAtom, (stats) =>
            addSpin(stats, event.summary, seat),
          );
        }
      }
      // Only a snapshot brings a round no event did.
      if (
        lastRound !== null &&
        !isSameSummary(lastRound, lastRoundShown?.summary ?? null)
      ) {
        lastRoundShown = { summary: lastRound, endedAt: ballLandsAt };
        store.set(viewChoiceAtom, null);
        const seat = seatHistory.seatAt(view.seq);
        const bets = lastRound.seats.find((each) => each.seat === seat)?.bets;
        // A view doesn't say who sat there, so it's yours only with your bets.
        const isYours =
          bets !== undefined &&
          snapshotBets !== null &&
          isSameBets(bets, snapshotBets);
        store.set(lastRoundSeatAtom, isYours ? seat : null);
      }
      if (store.get(isTableShownAtom)) {
        soundLanded(landed);
      }
      const text = announcement(landed, seatAt);
      if (text !== null) {
        // Counted from the store's last id, so a rebinding never reuses one.
        const id = (store.get(announcementAtom)?.id ?? 0) + 1;
        store.set(announcementAtom, { id, text });
      }
    },
    // Someone else got there first, so Join tries the next seat.
    refused: (reason, sent) =>
      reason === "seatTaken" &&
      sent?.kind === "sit" &&
      store.set(askForSeatAtom),
    gaveUp: () => betSender.gaveUp(),
    stop() {
      stopCounting();
      stopFollowingWatch();
      stopWatchTimer();
      betSender.stop();
    },
  };
}

export function rouletteBinding(
  timeline: Timeline,
): GameBinding<RouletteTypes> {
  return {
    atoms: ROULETTE_GAME_ATOMS,
    setLatestView: (store, view) => store.set(latestRouletteViewAtom, view),
    setDisplayedView: (store, view) =>
      store.set(displayedRouletteViewAtom, view),
    reset,
    opensAt: () => null,
    isAnswered,
    lastAwaitedSeq,
    releasedSeat: (event) =>
      event.type === "seatReleased" ? event.seat : null,
    // Once the latest view has no bets, a spin has paid them.
    unlockedBetCents: (latest, displayed, seat) =>
      seatStakeCents(latest, seat) > 0 ? seatStakeCents(displayed, seat) : 0,
    start: (store, seatHistory) => startSession(store, timeline, seatHistory),
  };
}

/** Binds a roulette table's connection and its timeline to the store. */
export function bindRouletteTable(
  store: Store,
  connection: TableConnection,
  timeline: Timeline,
): () => void {
  return bindTable(store, connection, timeline, rouletteBinding(timeline));
}
