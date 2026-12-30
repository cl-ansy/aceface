// What the app outside this folder can read and send. An atom that isn't listed
// is for this folder's files only.

export {
  currentTableAtom,
  seatNamesAtom,
  roundOpenAtom,
  connectionStatusAtom,
  stoppedStatusAtom,
  LINK_NOTICE_DELAY_MS,
  linkNoticeAtom,
  announcementAtom,
  lostSeatAtom,
  leftSeatAtom,
} from "@/state/table";
export type { LinkNotice, Announcement } from "@/state/table";

export { reconnectAtom } from "@/state/lobby";

export {
  tableViewAtom,
  tableRulesAtom,
  displayedViewAtom,
  timelineAtom,
  strategyStatsAtom,
  hasBetOutAtom,
  seatStatsAtom,
  tableStatsAtom,
  dealerCardsAtom,
  yourSeatsAtom,
  yourHandSeatsAtom,
  youAtom,
  yourSeatAtom,
  nearestEmptySeatAtom,
} from "@/state/tableViews";

export { latestBalanceCentsAtom } from "@/state/game";

export {
  walletAtom,
  isWalletKnownAtom,
  moneyElsewhereAtom,
  debtCentsAtom,
  balanceCentsAtom,
} from "@/state/wallet";

export {
  sentMessageAtom,
  repaymentAtom,
  bankruptcyStatusAtom,
  ANSWER_TIMEOUT_MS,
  canSendAtom,
  REJECTION_MS,
  rejectionAtom,
} from "@/state/sending";
export type {
  WalletRequestStatus,
  Repayment,
  Rejection,
} from "@/state/sending";

export {
  sendIntentAtom,
  sitAtom,
  secondsLeftAtom,
  timeWarningAtom,
  offeredActionsAtom,
  countdownAtom,
  legalActionsAtom,
  canBetAtom,
  OPEN_FOR_BETS,
  placingBetAtom,
  openSeatsAtom,
} from "@/state/play";

export { TIME_WARNING_SECONDS } from "@/state/countSecondsLeft";

export {
  takeMarkerAtom,
  debtDialogAtom,
  payDebtAtom,
  bankruptcyQuestionAtom,
  declareBankruptcyAtom,
  isBrokeAtom,
  canTakeMarkerAtom,
  bankruptcyOfferAtom,
  repayableCentsAtom,
} from "@/state/debt";
export type { BankruptcyOffer } from "@/state/debt";

export {
  tableSwitchAtom,
  switchObstacleAtom,
  SWITCH_TIMEOUT_MS,
  canSwitchTableAtom,
  switchTableAtom,
} from "@/state/switching";
