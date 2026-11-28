import 'server-only'

import { isNil } from 'lodash-es'

import { globalState } from '../global-state'
import { updateTool } from '../repos/tools'

interface ToolWaitingState {
  activeLabel: string | null
  waitingIds: string[]
}

const state = globalState<ToolWaitingState>('toolWaiting', () => {
  return { activeLabel: null, waitingIds: [] }
})

/**
 * Sets the label every waiting record says it is waiting for.
 */
export function setActiveLabel(label: string | null): void {
  state.activeLabel = label
}

/**
 * Rewrites position and waiting label of every record still waiting.
 */
export async function syncWaiting(): Promise<void> {
  const ids = [...state.waitingIds]

  for (const [index, id] of ids.entries()) {
    await updateTool(id, (record) => {
      if (record.status !== 'waiting') {
        return null
      }

      const waitingFor = state.activeLabel ?? undefined
      const queuePosition = index + 1

      if (record.waitingFor === waitingFor && record.queuePosition === queuePosition) {
        return null
      }

      return { ...record, waitingFor, queuePosition }
    })
  }
}

export function removeWaiting(id: string): void {
  const index = state.waitingIds.indexOf(id)

  if (index >= 0) {
    state.waitingIds.splice(index, 1)
  }
}

/**
 * Moves a queued record into the waiting list and gives it a position.
 */
export async function enqueueWaiting(id: string): Promise<void> {
  const waiting = await updateTool(id, (record) => {
    if (record.status !== 'queued') {
      return null
    }

    return { ...record, status: 'waiting' }
  })

  if (isNil(waiting)) {
    return
  }

  if (!state.waitingIds.includes(id)) {
    state.waitingIds.push(id)
  }

  await syncWaiting()
}

/**
 * Drops a cancelled run out of the waiting list and moves the rest up.
 */
export async function dropWaitingTool(id: string): Promise<void> {
  if (!state.waitingIds.includes(id)) {
    return
  }

  removeWaiting(id)
  await syncWaiting()
}
