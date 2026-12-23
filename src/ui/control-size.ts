export type ControlSize = 'sm' | 'md' | 'lg'

/**
 * Height class for every control. Tokens live in `globals.css`.
 */
export const CONTROL_HEIGHT_CLASSES = {
  sm: 'h-[var(--control-sm)]',
  md: 'h-[var(--control-md)]',
  lg: 'h-[var(--control-lg)]',
} satisfies Record<ControlSize, string>

/**
 * Square class for icon-only controls.
 */
export const CONTROL_SQUARE_CLASSES = {
  sm: 'size-[var(--control-sm)]',
  md: 'size-[var(--control-md)]',
  lg: 'size-[var(--control-lg)]',
} satisfies Record<ControlSize, string>

/**
 * Maps a 0.5.2 control height in px to the nearest token.
 * The prompt chips were 24 px and the clear button 32 px at the earlier sizes.
 */
export function controlSizeForLegacyHeight(heightPx: number): ControlSize {
  if (heightPx <= 28) {
    return 'sm'
  }

  if (heightPx <= 36) {
    return 'md'
  }

  return 'lg'
}
