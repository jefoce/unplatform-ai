/**
 * Short sides of the Grade preview in pixels: while dragging, while dragging on a slow
 * computer, once the sliders rest, and for a look thumbnail.
 */
export const GRADE_PREVIEW_PX = { drag: 512, slow: 256, sharp: 1080, thumb: 72 } as const

/**
 * A drag preview slower than this drops to the small picture.
 */
export const GRADE_PREVIEW_BUDGET_MS = 50

/**
 * Rest before the sharp preview renders.
 */
export const GRADE_SHARP_DELAY_MS = 180
