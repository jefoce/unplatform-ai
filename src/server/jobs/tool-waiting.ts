import 'server-only'

import { isNil } from 'lodash-es'

import { globalState } from '../global-state'
import { loadTool, updateTool } from '../repos/tools'
import { withLock } from '../sync/lock'

interface ToolWaitingState {
  activeLabel: string | null
  waitingIds: string[]
  order: Record<string, number>
  nextOrder: number
}

const state = globalState<ToolWaitingState>('toolWaiting', () => {
  return { activeLabel: null, waitingIds: [], order: {}, nextOrder: 0 }
})

/**
 * Sets the label every waiting record says it is waiting for.
 */
export function setActiveLabel(label: string | null): void {
  state.activeLabel = label
}

/**
 * Records request order before any await, so a faster disk read
 * cannot move a later run ahead.
 */
export function claimWaitingOrder(id: string): void {
  if (isNil(state.order[id])) {
    state.order[id] = state.nextOrder
    state.nextOrder += 1
  }
}

function dropAt(index: number): void {
  state.waitingIds.splice(index, 1)
}

async function syncWaitingLocked(): Promise<void> {
  const ids = [...state.waitingIds]
  let position = 0

  for (const id of ids) {
    const record = await loadTool(id)

    if (isNil(record) || record.status !== 'waiting') {
      const index = state.waitingIds.indexOf(id)

      if (index >= 0) {
        dropAt(index)
      }

      continue
    }

    position += 1

    const waitingFor = state.activeLabel ?? undefined

    await updateTool(id, (current) => {
      if (current.status !== 'waiting') {
        return null
      }

      if (current.waitingFor === waitingFor && current.queuePosition === position) {
        return null
      }

      return { ...current, waitingFor, queuePosition: position }
    })
  }
}

/**
 * Rewrites position and waiting label of every record still waiting.
 * Missing, cancelled and finished ids leave the list so positions stay gapless.
 */
export function syncWaiting(): Promise<void> {
  return withLock('toolWaitingSync', syncWaitingLocked)
}

export function removeWaiting(id: string): void {
  const index = state.waitingIds.indexOf(id)

  if (index >= 0) {
    dropAt(index)
  }

  delete state.order[id]
}

/**
 * Moves a queued record into the waiting list and gives it a position.
 */
export function enqueueWaiting(id: string): Promise<void> {
  // The same lock as the sync, so no sync reads the record before its status write.
  return withLock('toolWaitingSync', async () => {
    if (!state.waitingIds.includes(id)) {
      state.waitingIds.push(id)

      state.waitingIds.sort((left, right) => {
        return (state.order[left] ?? 0) - (state.order[right] ?? 0)
      })
    }

    // Write the label and position with the status, so a reader never sees a bare waiting row.
    const waitingFor = state.activeLabel ?? undefined
    const queuePosition = state.waitingIds.indexOf(id) + 1

    const waiting = await updateTool(id, (record) => {
      if (record.status !== 'queued') {
        return null
      }

      return { ...record, status: 'waiting', waitingFor, queuePosition }
    })

    if (isNil(waiting)) {
      removeWaiting(id)
      await syncWaitingLocked()

      return
    }

    await syncWaitingLocked()
  })
}

/**
 * Drops a cancelled run out of the waiting list and moves the rest up.
 */
export function dropWaitingTool(id: string): Promise<void> {
  return withLock('toolWaitingSync', async () => {
    if (!state.waitingIds.includes(id)) {
      return
    }

    removeWaiting(id)
    await syncWaitingLocked()
  })
}
