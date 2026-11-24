export const MIN_SCALE = 0.8
export const MAX_SCALE = 8
export const ZOOM_STEP = 1.25
export const PINCH_FACTOR = 0.01
export const FIT_STATE: StageState = { scale: 1, x: 0, y: 0 }

export interface StageState {
  scale: number
  x: number
  y: number
}

export function clampOffset(state: StageState): StageState {
  if (state.scale <= MIN_SCALE) {
    return { scale: MIN_SCALE, x: 0, y: 0 }
  }

  return state
}
