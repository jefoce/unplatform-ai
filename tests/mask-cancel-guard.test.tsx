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
    onSetPrompt: vi.fn(),
    onDeleteArea: vi.fn(),
    onAssignRef: vi.fn(),
    onUnassignRef: vi.fn(),
    onRemoveReference: vi.fn(),
    onRemoveRef: vi.fn(),
    onSetShape: vi.fn(),
    onSetVersion: vi.fn(),
    onReplaceRef: vi.fn(),
    restore: vi.fn(),
    save: vi.fn(async () => {}),
  }
}

interface RenderGuardParams {
  areas: MaskAreasState
  isApplying: boolean
  onCancelApply: () => void
  onClose: () => void
  onRestoreRefs: () => void
}

function renderGuard(params: RenderGuardParams) {
  const { areas, isApplying, onCancelApply, onClose, onRestoreRefs } = params

  return renderHook(
    (props: { activeId: string }) => {
      return useMaskCancelGuard({
        isOpen: true,
        isApplying,
        areas: { ...areas, activeId: props.activeId },
        activeMask: null,
        onCancelApply,
        onClose,
        onRestoreRefs,
      })
    },
    { initialProps: { activeId: 'a' } },
  )
}

beforeEach(() => {
  mocks.confirm.mockReset()
})

describe('useMaskCancelGuard', () => {
  it('keeps the editor when the discard is declined', async () => {
    const onClose = vi.fn()

    mocks.confirm.mockResolvedValueOnce(false)

    const { result, rerender } = renderGuard({
      areas: areasState('a'),
      isApplying: false,
      onCancelApply: vi.fn(),
      onClose,
      onRestoreRefs: vi.fn(),
    })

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

    mocks.confirm.mockResolvedValueOnce(true)

    const { result, rerender } = renderGuard({
      areas: areasState('a'),
      isApplying: false,
      onCancelApply: vi.fn(),
      onClose,
      onRestoreRefs: vi.fn(),
    })

    rerender({ activeId: 'b' })

    await act(async () => {
      result.current.onCancel()
      await Promise.resolve()
    })

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('cancels a running apply without asking to discard', () => {
    const onClose = vi.fn()
    const onCancelApply = vi.fn()

    const { result, rerender } = renderGuard({
      areas: areasState('a'),
      isApplying: true,
      onCancelApply,
      onClose,
      onRestoreRefs: vi.fn(),
    })

    rerender({ activeId: 'b' })

    act(() => {
      result.current.onCancel()
    })

    expect(onCancelApply).toHaveBeenCalledTimes(1)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
