import { createContext } from 'react'

import { FIT_STATE, type StageState } from './mask-stage-math'

/**
 * Current stage zoom and pan.
 * The mask canvas reads the scale to switch to nearest-neighbor pixels above 1:1,
 * the brush cursor reads the whole state to re-place itself after a zoom or pan.
 */
export const MaskZoomContext = createContext<StageState>(FIT_STATE)
