import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { resettableRootId, resetToOriginal } from '@/features/history/actions/reset-original'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'

const mocks = vi.hoisted(() => {
  return { setEditCover: vi.fn(), success: vi.fn() }
})

vi.mock('@/lib/api/edits', () => {
  return { setEditCover: mocks.setEditCover }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.success, error: vi.fn() } }
})

function version(id: string, parentId: string | null): EditVersion {
  return {
    id,
    parentId,
    toolId: id,
    file: `edits/record/${id}.png`,
    width: 10,
    height: 10,
    hasAlpha: false,
    label: id,
    createdAt: `2026-12-23T00:00:0${parentId === null ? 0 : 1}.000Z`,
    status: 'completed',
  }
}

const STACK: EditStack = {
  recordId: 'record',
  coverId: 'edit',
  versions: [version('root', null), version('edit', 'root')],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.setEditCover.mockResolvedValue(STACK)
  useHistoryVersionStore.getState().clear()
})

describe('reset to original', () => {
  it('is offered only while an edited version is on show', () => {
    expect(resettableRootId(STACK)).toBe('root')
    expect(resettableRootId({ ...STACK, coverId: 'root' })).toBeNull()
    expect(resettableRootId(null)).toBeNull()
  })

  it.each(['image', 'video'] as const)('only moves the cover of an %s', async (recordKind) => {
    await resetToOriginal({ recordKind, stack: STACK })

    expect(mocks.setEditCover.mock.calls).toEqual([[{ recordId: 'record', versionId: 'root' }]])
  })

  it('brings the edit back with Undo', async () => {
    await resetToOriginal({ recordKind: 'image', stack: STACK })
    mocks.success.mock.calls[0]?.[1].action.onClick()

    await vi.waitFor(() => {
      expect(mocks.setEditCover).toHaveBeenLastCalledWith({ recordId: 'record', versionId: 'edit' })
    })
  })

  it('moves an open viewer along and leaves another record alone', async () => {
    useHistoryVersionStore.getState().openVersion({ recordId: 'record', versionId: 'edit' })
    await resetToOriginal({ recordKind: 'image', stack: STACK })
    expect(useHistoryVersionStore.getState().viewed?.versionId).toBe('root')

    useHistoryVersionStore.getState().openVersion({ recordId: 'other', versionId: 'x' })
    await resetToOriginal({ recordKind: 'image', stack: STACK })
    expect(useHistoryVersionStore.getState().viewed).toEqual({ recordId: 'other', versionId: 'x' })
  })
})
