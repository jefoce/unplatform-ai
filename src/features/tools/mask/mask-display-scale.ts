import { createContext } from 'react'

/**
 * Stage display scale, screen pixels per image pixel.
 * Null until the natural image size and the fitted stage size are known.
 */
export const MaskDisplayScaleContext = createContext<number | null>(null)
