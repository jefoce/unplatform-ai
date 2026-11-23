/**
 * Accent surface shared by the video
 * and image Generate buttons.
 */
export const GENERATE_BUTTON_CLASSES =
  'shimmer text-on-accent hover:opacity-80 active:scale-[0.97] active:opacity-60'

/**
 * One disabled surface for
 * both Generate buttons.
 */
export const GENERATE_DISABLED_CLASSES =
  'bg-disabled-surface text-disabled opacity-40 cursor-not-allowed'

/**
 * Active surface unless the action is blocked.
 */
export function generateSurfaceClass(isBlocked: boolean): string {
  if (isBlocked) {
    return GENERATE_DISABLED_CLASSES
  }

  return GENERATE_BUTTON_CLASSES
}
