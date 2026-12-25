// What the app outside this folder can read and send. An atom that isn't listed
// is for this folder's files only.

export {
  currentTableAtom,
  tableViewAtom,
  displayedViewAtom,
  seatNamesAtom,
  roundOpenAtom,
  connectionStatusAtom,
  stoppedStatusAtom,
  LINK_NOTICE_DELAY_MS,
  linkNoticeAtom,
  announcementAtom,
  lostSeatAtom,
  timelineAtom,
  strategyStatsAtom,
  hasBetOutAtom,
  reconnectAtom,
  leftSeatAtom,
  seatStatsAtom,
  tableStatsAtom,
  dealerCardsAtom,
  yourSeatsAtom,
  yourHandSeatsAtom,
  youAtom,
  yourSeatAtom,
  latestBalanceCentsAtom,
} from "@/state/tableViews";
export type {
  StoppedStatus,
  LinkNotice,
  Announcement,
} from "@/state/tableViews";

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
  TIME_WARNING_SECONDS,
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
} from "@/state/walletRequests";
export type { BankruptcyOffer } from "@/state/walletRequests";

export {
  tableSwitchAtom,
  isHandInTheWayAtom,
  SWITCH_TIMEOUT_MS,
  canSwitchTableAtom,
  switchTableAtom,
} from "@/state/switching";
