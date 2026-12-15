// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { syncLiveProgress, useLiveProgressStore } from '@/features/history/list/live-progress-store'

import { record } from './helpers/history'

function runningRecord(percent: number): GenerationRecord {
  return {
    ...record('live-run'),
    status: 'in_progress',
    progress: { percent, queuePosition: null, waitingOn: null },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('live progress updates', () => {
  it('notifies subscribers at most four times a second', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const updates: number[] = []

    const unsubscribe = useLiveProgressStore.subscribe((state) => {
      updates.push(state.byId['live-run'] ?? -1)
    })

    for (let percent = 0; percent < 24; percent += 1) {
      syncLiveProgress([runningRecord(percent)])
      vi.advanceTimersByTime(83)
    }

    expect(updates.length).toBeLessThanOrEqual(8)
    expect(updates.length).toBeGreaterThan(1)
    expect(useLiveProgressStore.getState().byId['live-run']).toBe(21)

    vi.advanceTimersByTime(250)
    expect(useLiveProgressStore.getState().byId['live-run']).toBe(23)
    unsubscribe()
  })
})
