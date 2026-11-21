// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MaskEditMode } from '@/features/tools/mask/edit-mode'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'

class ResizeObserverMock {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/features/tools/mask/mask-canvas', () => {
  return {
    MaskCanvas: () => {
      return <div data-testid="mask-canvas" />
    },
  }
})

vi.mock('@/lib/api/edits', () => {
  return {
    getEditStack: () => {
      return Promise.resolve(null)
    },
  }
})

function openGeneratorEditor(reason: string | null): void {
  useMaskEditorStore.getState().open({
    recordId: null,
    versionId: null,
    uploadId: 'upload-one',
    generate: { reason, onGenerate: vi.fn() },
    src: '/api/media/uploads/upload-one',
    width: 8,
    height: 4,
  })
}

beforeEach(() => {
  useMaskEditorStore.getState().close()
})

afterEach(() => {
  cleanup()
})

describe('generator mask editor', () => {
  it('shows Generate instead of Cut out', () => {
    openGeneratorEditor(null)
    render(<MaskEditMode />)

    expect(screen.getByRole('button', { name: 'Generate' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Cut out' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Export mask' })).toBeTruthy()
  })

  it('disables Generate with the missing mask model reason', () => {
    const reason = 'No ComfyUI model accepts masks. Add UPAI Mask to a workflow.'

    openGeneratorEditor(reason)
    render(<MaskEditMode />)

    expect(screen.getByText(reason)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Generate' })).toHaveProperty('disabled', true)
  })
})
