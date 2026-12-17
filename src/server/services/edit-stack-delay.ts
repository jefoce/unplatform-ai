import 'server-only'

import { globalState } from '../global-state'

interface EditStackDelayState {
  ms: number
}

const state = globalState<EditStackDelayState>('editStackDelay', () => {
  return { ms: 0 }
})

/**
 * Dev-only delay applied before the edit stack response.
 */
export function setEditStackDelay(ms: number): void {
  state.ms = ms
}

/**
 * Waits for the configured edit stack delay, if any.
 */
export async function delayEditStack(): Promise<void> {
  if (state.ms <= 0) {
    return
  }

  await new Promise((resolve) => {
    setTimeout(resolve, state.ms)
  })
}
