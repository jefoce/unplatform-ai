// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskAreasState } from '@/features/tools/mask/use-mask-areas'
import { useMaskCancelGuard } from '@/features/tools/mask/use-mask-cancel-guard'

const mocks = vi.hoisted(() => {
  return {
    confirm: vi.fn(),
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

function areasState(activeId: string): MaskAreasState {
  return {
    areas: [],
    activeId,
    masks: [],
    hasContent: true,
    isReady: true,
    refUsage: {},
    onSelectArea: vi.fn(),
    onCreateBrush: vi.fn(),
    onCreateRect: vi.fn(),
    onUpdateRect: vi.fn(),
    onMoveArea: vi.fn(),
    onDeleteArea: vi.fn(),
    onAssignRef: vi.fn(),
    onUnassignRef: vi.fn(),
    onRemoveRef: vi.fn(),
    onSetShape: vi.fn(),
    onSetVersion: vi.fn(),
    onReplaceRef: vi.fn(),
    restore: vi.fn(),
    save: vi.fn(async () => {}),
  }
}

beforeEach(() => {
  mocks.confirm.mockReset()
})

describe('useMaskCancelGuard', () => {
  it('keeps the editor when the discard is declined', async () => {
    const onClose = vi.fn()
    const onRestoreRefs = vi.fn()
    const areas = areasState('a')

    mocks.confirm.mockResolvedValueOnce(false)

    const { result, rerender } = renderHook(
      (props: { activeId: string }) => {
        return useMaskCancelGuard({
          isOpen: true,
          areas: { ...areas, activeId: props.activeId },
          activeMask: null,
          onClose,
          onRestoreRefs,
        })
      },
      { initialProps: { activeId: 'a' } },
    )

    rerender({ activeId: 'b' })

    await act(async () => {
      result.current.onCancel()
      await Promise.resolve()
    })

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes the editor when the discard is confirmed', async () => {
    const onClose = vi.fn()
    const onRestoreRefs = vi.fn()
    const areas = areasState('a')

    mocks.confirm.mockResolvedValueOnce(true)

    const { result, rerender } = renderHook(
      (props: { activeId: string }) => {
        return useMaskCancelGuard({
          isOpen: true,
          areas: { ...areas, activeId: props.activeId },
          activeMask: null,
          onClose,
          onRestoreRefs,
        })
      },
      { initialProps: { activeId: 'a' } },
    )

    rerender({ activeId: 'b' })

    await act(async () => {
      result.current.onCancel()
      await Promise.resolve()
    })

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
