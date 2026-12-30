// The spin's moments, each counted from its start.

/** The wheel is up to its speed. */
export const WHEEL_UP_TO_SPEED_MS = 1000;
/** The ball leaves the groove for the deflectors. */
export const BALL_DROPS_MS = 5600;
/** The ball crosses from the bowl to the wheel, and turns with it from here on. */
export const BALL_ON_WHEEL_MS = 6000;
/** The ball is down the wheel's slope and starts to hop. */
export const BALL_HOPS_MS = 6250;
/** How long each hop lasts. */
export const HOP_MS = [550, 450, 350] as const;
/** The ball has stopped sliding round the wheel and stays over its pocket. */
export const BALL_OVER_POCKET_MS = 7700;
/** The ball touches the pocket's floor, then bounces once. */
export const BALL_IN_POCKET_MS = 7750;
/** The ball lies still in its pocket, and the scene shows the number. */
export const BALL_LANDS_MS = 8000;
/** The wheel starts to slow. */
export const WHEEL_SLOWS_MS = BALL_LANDS_MS;
/** The wheel has stopped, inside the engine's SPIN_MS. */
export const WHEEL_STOPS_MS = 10_000;

/** Queued time from earlier updates before a flush: one spin never sets it off, and with two whole ones queued the next update lands both. */
export const MAX_BACKLOG_MS = WHEEL_STOPS_MS;

/** How long the camera stays on the wheel once the ball has landed, 2 seconds past the wheel's stop, unless you look at the layout first. */
export const WATCH_LANDED_MS = 4000;
