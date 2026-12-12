import 'server-only'

import { globalState } from '../global-state'

interface BlurPreviewDelayState {
  ms: number
}

const state = globalState<BlurPreviewDelayState>('blurPreviewDelay', () => {
  return { ms: 0 }
})

/**
 * Dev-only delay applied before the blur preview response.
 */
export function setBlurPreviewDelay(ms: number): void {
  state.ms = ms
}

/**
 * Waits for the configured blur preview delay, if any.
 */
export async function delayBlurPreview(): Promise<void> {
  if (state.ms <= 0) {
    return
  }

  await new Promise((resolve) => {
    setTimeout(resolve, state.ms)
  })
}
