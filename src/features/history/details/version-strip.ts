/**
 * One compact version row plus the gap below it, in px.
 */
export const VERSION_STRIP_ROW_HEIGHT = 38

const VERSION_STRIP_GAP = 2
const VERSION_STRIP_MIN_ROWS = 2
const VERSION_STRIP_MAX_ROWS = 4

function fittedRows(mediaHeight: number): number {
  const fit = Math.floor(mediaHeight / VERSION_STRIP_ROW_HEIGHT)

  return Math.min(VERSION_STRIP_MAX_ROWS, Math.max(VERSION_STRIP_MIN_ROWS, fit))
}

/**
 * Strip height that fits the media, two rows at least and four at most.
 */
export function versionStripMaxHeight(mediaHeight: number): number {
  return fittedRows(mediaHeight) * VERSION_STRIP_ROW_HEIGHT + VERSION_STRIP_GAP
}

/**
 * Rows a capped strip shows before it scrolls.
 */
export function versionStripVisibleRows(maxHeight: number): number {
  return Math.floor((maxHeight - VERSION_STRIP_GAP) / VERSION_STRIP_ROW_HEIGHT)
}
