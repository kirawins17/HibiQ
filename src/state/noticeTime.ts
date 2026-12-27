/**
 * The times every notice under the top bar keeps. The listener gets 3 seconds to read one, counted from
 * when it stands still (onSettled in src/ui/Notice.tsx): the drop out of the bar comes on top of it, and
 * so does the way out. The 200 ms over are for a slow PC, where a frame or two is lost at either end.
 */
export const HOLD = 3200
/** added when no notice has reported that it stands still: the window is hidden, or the page is very busy */
export const LATE = 2500
/** the last one is swallowed and gone (SWALLOW_MS in src/ui/swallow.ts) before the next drops in */
export const GAP = 900
