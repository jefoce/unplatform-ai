import { createContext } from 'react'

/**
 * Current stage zoom scale, 1 at fit.
 * The mask canvas uses it to switch to nearest-neighbor pixels above 1:1.
 */
export const MaskZoomContext = createContext(1)
