const KEPT_SRC_ROOT = 'src/server/tools'
const KEPT_SRC_PREFIXES = new Set(['src', 'src/server', KEPT_SRC_ROOT])

/**
 * Keeps every forked engine entry and its sibling modules, drops the rest of src.
 * @param {string} relative
 * @returns {boolean}
 */
export function isKeptSrcPath(relative) {
  if (KEPT_SRC_PREFIXES.has(relative)) return true
  if (!relative.startsWith(`${KEPT_SRC_ROOT}/`)) return false
  const parts = relative.slice(KEPT_SRC_ROOT.length + 1).split('/')
  if (parts.length === 1) return true
  return parts.length === 2 && parts[1].endsWith('.mjs')
}
