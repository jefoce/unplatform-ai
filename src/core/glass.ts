export const GLASS_LEVELS = ['full', 'light', 'off'] as const

export type GlassLevel = (typeof GLASS_LEVELS)[number]

const LINUX_GLASS_LEVELS = ['light', 'off'] as const

/**
 * Levels offered on a platform.
 * Linux renders backdrop blur wrong, so Full is not offered there.
 */
export function levelsForOs(isLinux: boolean): readonly GlassLevel[] {
  if (isLinux) {
    return LINUX_GLASS_LEVELS
  }

  return GLASS_LEVELS
}
