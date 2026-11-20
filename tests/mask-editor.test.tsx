// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MaskEditMode } from '@/features/tools/mask/edit-mode'
import { MASK_OPERATIONS } from '@/features/tools/mask/mask-editor-operations'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { MASK_EDIT_TOOLS } from '@/features/tools/mask/mask-editor-types'
import { MaskToolbar } from '@/features/tools/mask/mask-toolbar'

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

function openEditor(versionId: string | null): void {
  useMaskEditorStore.getState().open({
    recordId: 'record-one',
    versionId,
    src: '/api/media/images/source.png',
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

describe('mask editor lists', () => {
  it('keeps the edit tools and mask operations', () => {
    expect(MASK_EDIT_TOOLS).toContain('brush')
    expect(MASK_OPERATIONS).toContain('invert')
  })
})

describe('mask editor', () => {
  it('opens on the brush with segment disabled and a visible reason', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    const segment = screen.getByRole('button', { name: /Segment/ })

    expect(screen.getByRole('dialog', { name: 'Mask editor' })).toBeTruthy()
    expect(segment).toHaveProperty('disabled', true)
    expect(segment.getAttribute('title')).toContain('point prompts')
    expect(screen.getByRole('button', { name: 'Brush' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('switches tools and brush size from the keyboard', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    const erase = screen.getByRole('button', { name: 'Erase' })

    expect(screen.getByText('16px')).toBeTruthy()

    fireEvent.keyDown(window, { key: 'e' })
    fireEvent.keyDown(window, { key: '[' })

    expect(erase.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('14px')).toBeTruthy()
  })

  it('ignores keys while typing in an input', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    const input = document.createElement('input')

    document.body.append(input)

    fireEvent.keyDown(window, { key: 'e' })
    fireEvent.keyDown(input, { key: 'b' })

    expect(screen.getByRole('button', { name: 'Erase' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('closes without saving on cancel', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(useMaskEditorStore.getState().request).toBeNull()
  })

  it('runs mask operations from the toolbar', () => {
    const onInvert = vi.fn()
    const onClear = vi.fn()

    render(
      <MaskToolbar
        tool="brush"
        radius={16}
        hardness={0.8}
        growStep={2}
        featherStep={4}
        canUndo={false}
        canRedo={false}
        onToolChange={vi.fn()}
        onRadiusChange={vi.fn()}
        onHardnessChange={vi.fn()}
        onInvert={onInvert}
        onGrow={vi.fn()}
        onShrink={vi.fn()}
        onFeather={vi.fn()}
        onClear={onClear}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Invert mask' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear mask' }))

    expect(onInvert).toHaveBeenCalledOnce()
    expect(onClear).toHaveBeenCalledOnce()
  })
})
