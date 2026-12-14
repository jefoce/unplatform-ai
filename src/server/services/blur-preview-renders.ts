import 'server-only'

import { globalState } from '../global-state'

interface BlurPreviewRendersState {
  count: number
}

const state = globalState<BlurPreviewRendersState>('blurPreviewRenders', () => {
  return { count: 0 }
})

/**
 * Counts the blur previews the engine really renders, so a drag e2e can prove
 * the client does not ask for one per throttle tick. A cache hit never counts.
 */
export function countBlurPreviewRender(): void {
  state.count += 1
}

export function resetBlurPreviewRenders(): void {
  state.count = 0
}

export function readBlurPreviewRenders(): number {
  return state.count
}
