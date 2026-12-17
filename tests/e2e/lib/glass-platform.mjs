/**
 * Glass level Linux paints when Full is requested.
 * WebKitGTK renders backdrop blur wrong, so Full is not offered there.
 */
export const LINUX_SAFE_GLASS = 'light'

const ALL_GLASS_LEVELS = ['full', 'light', 'off']
const LINUX_GLASS_LEVELS = ['light', 'off']

/**
 * Level the app actually applies for a requested glass level.
 */
export function appliedGlassLevel(level, isLinux) {
  if (isLinux && level === 'full') {
    return LINUX_SAFE_GLASS
  }

  return level
}

/**
 * Glass levels a platform offers, so a test never waits for a dropped level.
 */
export function glassLevelsForOs(isLinux) {
  if (isLinux) {
    return LINUX_GLASS_LEVELS
  }

  return ALL_GLASS_LEVELS
}

/**
 * Surface alpha a level paints. Linux solids are opaque for every level.
 */
export function expectedSurfaceAlpha(level, isLinux) {
  if (isLinux) {
    return 1
  }

  return level === 'light' ? 0.88 : null
}

/**
 * True when the loaded page runs the Linux platform branch.
 */
export async function readIsLinux(driver) {
  return driver.evaluate(`document.documentElement.dataset.os === 'linux'`)
}
