export const CONTROL_SIZES = ['sm', 'md', 'lg'] as const

export type ControlSize = (typeof CONTROL_SIZES)[number]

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
