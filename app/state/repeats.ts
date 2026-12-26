import type { ServerMessage } from "@/connection/TableConnection";
import type { AnyGame } from "@/state/games";
import type { SentMessage } from "@/state/sending";

function isRepeat(sent: SentMessage, first: SentMessage): boolean {
  return sent.kind === "act" && JSON.stringify(sent) === JSON.stringify(first);
}

/**
 * Tells the refusal of an action you sent again, when the first one went
 * through after all, from one worth hearing about. The table answers in the
 * order you sent, so a repeat's answer is the next one after the first's.
 */
export type RepeatTracker = {
  /** Takes an action whose answer hasn't come in time. */
  gaveUpOn(sent: SentMessage): void;
  /** Takes each message, with what's waiting for an answer. Whether it only refuses a repeat. */
  isRepeatRefused(
    message: ServerMessage<AnyGame>,
    waiting: SentMessage | null,
  ): boolean;
};

export function createRepeatTracker(
  isAnswered: (sent: SentMessage, message: ServerMessage<AnyGame>) => boolean,
): RepeatTracker {
  let unanswered: ReadonlyArray<SentMessage> = [];
  let repeats: ReadonlyArray<SentMessage> = [];
  return {
    gaveUpOn(sent) {
      unanswered = [...unanswered, sent];
    },
    isRepeatRefused(message, waiting) {
      if (message.kind === "snapshot") {
        // Nothing sent before a reconnect is answered after it.
        unanswered = [];
        repeats = [];
        return false;
      }
      if (message.kind === "rejected") {
        if (repeats.length > 0) {
          repeats = repeats.slice(1);
          return true;
        }
        unanswered = unanswered.slice(1);
        return false;
      }
      const [repeat] = repeats;
      if (repeat !== undefined) {
        // It went through as well, as the same bet again does.
        repeats = isAnswered(repeat, message) ? repeats.slice(1) : repeats;
        return false;
      }
      const [first, ...later] = unanswered;
      if (first === undefined || !isAnswered(first, message)) {
        return false;
      }
      const sent = waiting === null ? later : [...later, waiting];
      const others = sent.findIndex((each) => !isRepeat(each, first));
      repeats = others === -1 ? sent : sent.slice(0, others);
      unanswered = later.slice(repeats.length);
      return false;
    },
  };
}
