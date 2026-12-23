// @vitest-environment jsdom
import { useRef } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { maskEditorToolsFor } from '@/features/tools/mask/mask-editor-tools'
import type { MaskEditTool } from '@/features/tools/mask/mask-editor-types'
import type * as MaskRasterModule from '@/features/tools/mask/mask-raster'
import { MaskEditMode } from '@/features/tools/mask/MaskEditMode'
import { useEditZoom } from '@/features/tools/mask/use-edit-zoom'
import { useMaskKeys } from '@/features/tools/mask/use-mask-keys'
import { Popover, PopoverAnchor, PopoverContent } from '@/ui/Popover'

class ResizeObserverMock {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/features/tools/mask/MaskCanvas', () => {
  return {
    MaskCanvas: () => {
      return null
    },
  }
})

vi.mock('@/features/tools/mask/mask-raster', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskRasterModule>()

  return {
    ...actual,
    loadMaskBytes: async (params: { width: number; height: number }) => {
      return new Uint8Array(params.width * params.height).fill(255)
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

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

beforeEach(() => {
  useMaskEditorStore.getState().close()
})

const handleNoop = (): void => {}

interface PortalHarnessProps {
  onToolChange: (tool: MaskEditTool) => void
}

function PortalHarness(props: PortalHarnessProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const zoom = useEditZoom({ containerRef, resetKey: 'portal', isPanMode: false })

  useMaskKeys({
    isOpen: true,
    radius: 16,
    activeAreaId: null,
    toolAccess: maskEditorToolsFor(null),
    onToolChange: props.onToolChange,
    onOperation: handleNoop,
    onRadiusChange: handleNoop,
    onUndo: handleNoop,
    onRedo: handleNoop,
    onDeleteArea: handleNoop,
  })

  return (
    <div role="dialog">
      <div data-mask-editor>
        <div ref={containerRef} onWheel={zoom.handleWheel}>
          <output data-testid="zoom">{String(zoom.state.scale)}</output>
          <Popover open>
            <PopoverAnchor asChild>
              <div data-testid="anchor" />
            </PopoverAnchor>
            <PopoverContent align="start">
              <textarea aria-label="Text for area 1" />
              <button type="button">Pick option</button>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </div>
  )
}

function openEditor(): void {
  useMaskEditorStore.getState().open({
    recordId: 'record-one',
    versionId: 'version-one',
    uploadId: null,
    src: '/api/media/images/source.png',
    width: 8,
    height: 4,
    hasAlpha: false,
  })
}

function openUploadEditor(): void {
  useMaskEditorStore.getState().open({
    recordId: null,
    versionId: null,
    uploadId: 'upload-a',
    src: '/api/media/uploads/upload-a',
    width: 8,
    height: 4,
    hasAlpha: false,
    maskRefs: ['/api/media/masks/mask-1'],
  })
}

describe('mask editor portal events', () => {
  it('keeps the zoom unchanged when the wheel is over an open popover', () => {
    render(<PortalHarness onToolChange={handleNoop} />)

    const field = screen.getByLabelText('Text for area 1')
    const zoom = screen.getByTestId('zoom')

    fireEvent.wheel(field, { deltaY: -100 })

    expect(zoom.textContent).toBe('1')
  })

  it('ignores editor shortcuts whose target sits in a popover portal', () => {
    const onToolChange = vi.fn()

    render(<PortalHarness onToolChange={onToolChange} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Pick option' }), { key: 'e' })

    expect(onToolChange).not.toHaveBeenCalled()
  })
})

describe('mask editor Escape cancel', () => {
  it('cancels the editor on Escape while a toolbar tooltip is open', async () => {
    openEditor()
    render(<MaskEditMode />)

    const brush = screen.getByRole('button', { name: 'Brush' })

    fireEvent.focus(brush)
    expect(await screen.findByRole('tooltip')).toBeTruthy()
    fireEvent.keyDown(brush, { key: 'Escape', code: 'Escape' })

    expect(useMaskEditorStore.getState().request).toBeNull()
  })

  it('cancels the editor on Escape when focus sits outside the dialog', () => {
    openEditor()
    render(<MaskEditMode />)

    const pageButton = document.createElement('button')

    document.body.append(pageButton)
    pageButton.focus()
    fireEvent.keyDown(pageButton, { key: 'Escape', code: 'Escape' })

    expect(useMaskEditorStore.getState().request).toBeNull()
  })

  it('cancels the editor on Escape from the stage', () => {
    openEditor()
    render(<MaskEditMode />)

    const stage = screen.getByRole('dialog')

    stage.focus()
    fireEvent.keyDown(stage, { key: 'Escape', code: 'Escape' })

    expect(useMaskEditorStore.getState().request).toBeNull()
  })

  it('cancels the editor on Escape right after open', () => {
    openEditor()
    render(<MaskEditMode />)

    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })

    expect(useMaskEditorStore.getState().request).toBeNull()
  })
})

describe('mask editor Escape popover', () => {
  it('closes an open text field popover first and then the editor on Escape', async () => {
    const widthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    const heightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)

    openUploadEditor()
    render(<MaskEditMode />)

    const textButton = await screen.findByRole('button', { name: 'Edit text for area 1' })

    fireEvent.click(textButton)
    const field = await screen.findByRole('textbox', { name: 'Text for area 1' })

    expect(document.activeElement).toBe(field)

    fireEvent.keyDown(field, { key: 'Escape', code: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: 'Text for area 1' })).toBeNull()
    })

    expect(useMaskEditorStore.getState().request).not.toBeNull()

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape' })

    expect(useMaskEditorStore.getState().request).toBeNull()
    widthSpy.mockRestore()
    heightSpy.mockRestore()
  })
})

describe('mask editor Space portal guard', () => {
  it('does not pan when Space is pressed in a portal field or control', () => {
    openEditor()
    render(<MaskEditMode />)

    const board = document.querySelector('[data-mask-stage] > div')
    const field = document.createElement('textarea')
    const portalButton = document.createElement('button')
    const portal = document.createElement('div')

    portal.setAttribute('data-radix-popper-content-wrapper', '')
    portal.append(field, portalButton)
    document.body.append(portal)

    fireEvent.keyDown(window, { code: 'Space' })
    expect(board?.className).toContain('cursor-grab')
    fireEvent.keyUp(window, { code: 'Space' })
    expect(board?.className).not.toContain('cursor-grab')

    fireEvent.keyDown(field, { code: 'Space' })
    expect(board?.className).not.toContain('cursor-grab')

    fireEvent.keyDown(portalButton, { code: 'Space' })
    expect(board?.className).not.toContain('cursor-grab')
  })
})
