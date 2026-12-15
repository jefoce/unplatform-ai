// @vitest-environment jsdom
import { useRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MaskEditMode } from '@/features/tools/mask/edit-mode'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { maskEditorToolsFor } from '@/features/tools/mask/mask-editor-tools'
import type { MaskEditTool } from '@/features/tools/mask/mask-editor-types'
import { useEditZoom } from '@/features/tools/mask/use-edit-zoom'
import { useMaskKeys } from '@/features/tools/mask/use-mask-keys'
import { Popover, PopoverAnchor, PopoverContent } from '@/ui/Popover'

class ResizeObserverMock {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/features/tools/mask/mask-canvas', () => {
  return {
    MaskCanvas: () => {
      return null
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

  it('does not pan when Space is pressed in a portal field or control', () => {
    openEditor()
    render(<MaskEditMode />)

    const board = document.querySelector('[data-mask-stage] > div')
    const field = document.createElement('textarea')
    const portalButton = document.createElement('button')

    document.body.append(field, portalButton)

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
