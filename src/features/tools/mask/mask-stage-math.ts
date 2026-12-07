export const MIN_SCALE = 0.25
export const MAX_SCALE = 8
export const ZOOM_STEP = 1.25
export const PINCH_FACTOR = 0.01
export const FIT_STATE: StageState = { scale: 1, x: 0, y: 0 }

/**
 * Smallest ring the cursor keeps so the brush stays findable at low zoom.
 */
export const MIN_CURSOR_DIAMETER_PX = 6

export interface StageState {
  scale: number
  x: number
  y: number
}

export interface BrushRingParams {
  radius: number
  displayScale: number
  zoomScale: number
  stageWidth: number
  stageHeight: number
}

export interface BrushRing {
  diameter: number
  isCrosshair: boolean
}

export function clampOffset(state: StageState): StageState {
  if (state.scale <= MIN_SCALE) {
    return { scale: MIN_SCALE, x: 0, y: 0 }
  }

  return state
}

/**
 * Screen footprint of the brush at the current zoom.
 * Capped at the stage so a huge brush turns into a crosshair instead of a lost ring.
 */
export function brushRingOf(params: BrushRingParams): BrushRing {
  const { radius, displayScale, zoomScale, stageWidth, stageHeight } = params
  const raw = radius * 2 * displayScale * zoomScale
  const stageSize = Math.min(stageWidth, stageHeight)
  const isCrosshair = stageSize > 0 && raw > stageSize
  const cap = stageSize > MIN_CURSOR_DIAMETER_PX ? stageSize : Number.POSITIVE_INFINITY

  return {
    diameter: Math.min(Math.max(raw, MIN_CURSOR_DIAMETER_PX), cap),
    isCrosshair,
  }
}
