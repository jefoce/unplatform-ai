/**
 * One accent surface for the primary action buttons.
 * The ring and glow are painted by the accent-surface utility in globals.css.
 */
export const ACCENT_BUTTON_CLASSES = 'accent-surface text-on-accent active:scale-[0.97]'

/**
 * One disabled surface for every accent button.
 * Opaque and positioned, so the field never paints over the fill.
 */
export const ACCENT_DISABLED_CLASSES =
  'relative bg-accent-disabled text-accent-disabled-fg cursor-not-allowed transition-none'

/**
 * Enabled surface, or the disabled one when the action cannot run.
 */
export function accentSurfaceClass(isDisabled: boolean): string {
  if (isDisabled) {
    return ACCENT_DISABLED_CLASSES
  }

  return ACCENT_BUTTON_CLASSES
}
