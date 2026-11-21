// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MaskEditMode } from '@/features/tools/mask/edit-mode'
import { MASK_OPERATIONS } from '@/features/tools/mask/mask-editor-operations'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { MASK_EDIT_TOOLS } from '@/features/tools/mask/mask-editor-types'
import { createRenderer, releaseRenderer } from '@/features/tools/mask/mask-renderer'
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

    const segment = screen.getByRole('button', { name: /Segment/ })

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
        segmentSources={[]}
        segmentSelectedKey={null}
        onSelectSegmentModel={vi.fn()}
        onSegmentDownload={vi.fn()}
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

class WorkerMock {
  static instances: WorkerMock[] = []
  messages: unknown[] = []
  isTerminated = false

  constructor() {
    WorkerMock.instances.push(this)
  }

  postMessage(message: unknown): void {
    this.messages.push(message)
  }

  terminate(): void {
    this.isTerminated = true
  }
}

function transferableCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')

  Object.defineProperty(canvas, 'transferControlToOffscreen', {
    value: () => {
      return {}
    },
  })

  return canvas
}

describe('mask renderer', () => {
  beforeEach(() => {
    WorkerMock.instances = []
    vi.stubGlobal('Worker', WorkerMock)
  })

  it('reuses one renderer per canvas and never falls back after a transfer', async () => {
    const canvas = transferableCanvas()
    const getContext = vi.spyOn(canvas, 'getContext')

    const first = createRenderer(canvas, { width: 16, height: 8 })
    const second = createRenderer(canvas, { width: 16, height: 8 })

    expect(second).toBe(first)
    expect(WorkerMock.instances).toHaveLength(1)
    expect(canvas.dataset.maskRenderer).toBe('worker')
    expect(getContext).not.toHaveBeenCalled()

    releaseRenderer(canvas)

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    const third = createRenderer(canvas, { width: 16, height: 8 })

    expect(WorkerMock.instances[0]?.isTerminated).toBe(true)
    expect(canvas.dataset.maskRenderer).toBe('worker')
    expect(getContext).not.toHaveBeenCalled()

    expect(() => {
      third.setMask({ mask: new Uint8Array(128), width: 16, height: 8 })
    }).not.toThrow()
  })

  it('stays offline when the worker fails after the transfer', () => {
    class FailingWorker extends WorkerMock {
      override postMessage(): void {
        throw new Error('worker unavailable')
      }
    }

    vi.stubGlobal('Worker', FailingWorker)

    const canvas = transferableCanvas()
    const getContext = vi.spyOn(canvas, 'getContext')
    const renderer = createRenderer(canvas, { width: 8, height: 8 })

    expect(canvas.dataset.maskRenderer).toBe('worker')
    expect(getContext).not.toHaveBeenCalled()

    expect(() => {
      renderer.setMask({ mask: new Uint8Array(64), width: 8, height: 8 })
    }).not.toThrow()
  })
})
