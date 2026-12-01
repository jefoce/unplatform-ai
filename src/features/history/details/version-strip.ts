/**
 * One compact version row plus the gap below it, in px.
 */
export const VERSION_STRIP_ROW_HEIGHT = 40

const VERSION_STRIP_GAP = 2
const VERSION_STRIP_MIN_ROWS = 2

/**
 * Strip height that keeps two rows visible before the row grows or scrolls.
 */
export const VERSION_STRIP_MIN_HEIGHT =
  VERSION_STRIP_MIN_ROWS * VERSION_STRIP_ROW_HEIGHT + VERSION_STRIP_GAP
