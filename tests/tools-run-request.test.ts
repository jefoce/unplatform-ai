import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'

const RECORD_ID = 'record-one'
const VERSION_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3303'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
})

afterEach(() => {
  useHistoryVersionStore.getState().clear()
  vi.useRealTimers()
})

describe('tools run request', () => {
  it('expires five seconds after the viewer opens, not after the request', () => {
    useHistoryVersionStore.getState().requestToolsRun(RECORD_ID, VERSION_ID)

    vi.setSystemTime(new Date('2026-01-01T00:10:00.000Z'))

    useHistoryVersionStore.getState().startToolsRunWindow()
    vi.advanceTimersByTime(5001)

    expect(useHistoryVersionStore.getState().takeToolsRun(RECORD_ID)).toBeNull()
  })

  it('is consumed on the first mount', () => {
    useHistoryVersionStore.getState().requestToolsRun(RECORD_ID, VERSION_ID)
    useHistoryVersionStore.getState().startToolsRunWindow()

    const request = useHistoryVersionStore.getState().takeToolsRun(RECORD_ID)

    expect(request).toEqual({ recordId: RECORD_ID, versionId: VERSION_ID })
    expect(useHistoryVersionStore.getState().takeToolsRun(RECORD_ID)).toBeNull()
  })

  it('is cleared when the viewer closes', () => {
    useHistoryVersionStore.getState().requestToolsRun(RECORD_ID, VERSION_ID)
    useHistoryVersionStore.getState().startToolsRunWindow()
    useHistoryVersionStore.getState().clear()

    expect(useHistoryVersionStore.getState().takeToolsRun(RECORD_ID)).toBeNull()
  })

  it('ignores a stale version id', () => {
    useHistoryVersionStore.getState().requestToolsRun(RECORD_ID, 'stale-version')
    useHistoryVersionStore.getState().requestToolsRun(RECORD_ID, VERSION_ID)
    useHistoryVersionStore.getState().startToolsRunWindow()

    expect(useHistoryVersionStore.getState().takeToolsRun(RECORD_ID)).toEqual({
      recordId: RECORD_ID,
      versionId: VERSION_ID,
    })
  })

  it('ignores a request for another record', () => {
    useHistoryVersionStore.getState().requestToolsRun(RECORD_ID, VERSION_ID)
    useHistoryVersionStore.getState().startToolsRunWindow()

    expect(useHistoryVersionStore.getState().takeToolsRun('record-two')).toBeNull()
    expect(useHistoryVersionStore.getState().takeToolsRun(RECORD_ID)).not.toBeNull()
  })
})
