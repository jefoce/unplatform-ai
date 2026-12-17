// Fixed ceiling from the 20ee806d base (132 MB) plus 300 MB. Dated 2026-12-03.
export const MAIN_RSS_LIMIT_MB = 432

/**
 * True when the settled main RSS stays under the fixed ceiling.
 * @param {number} afterUnloadMb
 * @returns {boolean}
 */
export function isMainRssWithinLimit(afterUnloadMb) {
  return afterUnloadMb <= MAIN_RSS_LIMIT_MB
}
