// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MASK_OPERATIONS } from '@/features/tools/mask/mask-editor-operations'
import type { MaskEditorState } from '@/features/tools/mask/mask-editor-state'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { MASK_EDIT_TOOLS, type MaskEditTool } from '@/features/tools/mask/mask-editor-types'
import { createRenderer, releaseRenderer } from '@/features/tools/mask/mask-renderer'
import { MaskEditMode } from '@/features/tools/mask/MaskEditMode'
import { MaskToolbar } from '@/features/tools/mask/MaskToolbar'

class ResizeObserverMock {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/features/tools/mask/MaskCanvas', () => {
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

const TOOL_ACCESS = {
  isToolAllowed: () => {
    return true
  },
  resolveTool: (tool: MaskEditTool) => {
    return tool
  },
  canInvert: true,
  canRefine: true,
  defaultDrawingTool: 'brush',
} as const

function openEditor(versionId: string | null): void {
  useMaskEditorStore.getState().open({
    recordId: 'record-one',
    versionId,
    uploadId: null,
    src: '/api/media/images/source.png',
    width: 8,
    height: 4,
    hasAlpha: false,
  })
}

beforeEach(() => {
  useMaskEditorStore.getState().close()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

describe('mask editor lists', () => {
  it('keeps the edit tools and mask operations', () => {
    expect(MASK_EDIT_TOOLS).toContain('brush')
    expect(MASK_OPERATIONS).toContain('invert')
  })
})

describe('mask editor', () => {
  it('opens on the brush with the segment tool enabled', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    const segment = screen.getByRole('button', { name: 'Segment' })

    expect(screen.getByRole('dialog', { name: 'Mask editor' })).toBeTruthy()
    expect(segment).toHaveProperty('disabled', false)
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

  it('selects the hand tool with H and offers only Apply to finish', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    fireEvent.keyDown(window, { key: 'h' })

    expect(screen.getByRole('button', { name: 'Hand' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Apply' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Generate' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cut out' })).toBeNull()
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

    const editor: Partial<MaskEditorState> = {
      mode: 'mask',
      tool: 'brush',
      toolAccess: TOOL_ACCESS,
      radius: 16,
      hardness: 0.8,
      growStep: 2,
      featherStep: 4,
      canUndo: false,
      canRedo: false,
      segmentSources: [],
      segmentSelectedKey: null,
      onSelectSegmentModel: vi.fn(),
      onSegmentDownload: vi.fn(),
      onToolChange: vi.fn(),
      onRadiusChange: vi.fn(),
      onHardnessChange: vi.fn(),
      onInvert,
      onGrow: vi.fn(),
      onShrink: vi.fn(),
      onFeather: vi.fn(),
      onClear,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
    }

    render(<MaskToolbar editor={editor as MaskEditorState} />)

    fireEvent.click(screen.getByRole('button', { name: 'Invert mask' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear mask' }))

    expect(onInvert).toHaveBeenCalledOnce()
    expect(onClear).toHaveBeenCalledOnce()
  })
})

describe('mask editor apply', () => {
  it('disables Apply and warns until a mask is painted', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    const apply = screen.getByRole('button', { name: 'Apply' })

    expect(apply).toHaveProperty('disabled', true)

    const hint = screen.getByText('Need at least one mask')

    expect(hint.closest('[data-mask-hint]')).not.toBeNull()
  })
})

describe('mask renderer', () => {
  it('reuses one main-thread renderer per canvas', async () => {
    const canvas = document.createElement('canvas')
    const getContext = vi.spyOn(canvas, 'getContext')
    const first = createRenderer(canvas, { size: { width: 16, height: 8 } })
    const second = createRenderer(canvas, { size: { width: 16, height: 8 } })

    expect(second).toBe(first)
    expect(canvas.dataset.maskRenderer).toBe('main')
    expect(getContext).toHaveBeenCalledTimes(1)

    releaseRenderer(canvas)

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    const third = createRenderer(canvas, { size: { width: 16, height: 8 } })

    expect(third).not.toBe(first)
    expect(canvas.dataset.maskRenderer).toBe('main')

    expect(() => {
      third.setMask({ mask: new Uint8Array(128), width: 16, height: 8 })
      third.paintRegion({ rect: { x: 0, y: 0, width: 4, height: 4 } })
    }).not.toThrow()

    getContext.mockRestore()
  })
})

describe('mask segment control', () => {
  it('folds the segment tier into the Segment button', () => {
    openEditor('version-one')
    render(<MaskEditMode />)

    const control = document.querySelector('[data-mask-segment]')
    const trigger = screen.getByRole('button', { name: /Segment tier/ })

    expect(control).not.toBeNull()
    expect(trigger).toBeTruthy()
    expect(document.querySelector('[data-mask-engine-row]')).toBeNull()
    expect(screen.queryByText('Model')).toBeNull()
  })
})
