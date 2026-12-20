// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import type * as MaskRasterModule from '@/features/tools/mask/mask-raster'
import { MaskEditMode } from '@/features/tools/mask/MaskEditMode'

const mocks = vi.hoisted(() => {
  return {
    pointerDown: vi.fn(),
    pointerMove: vi.fn(),
    pointerUp: vi.fn(),
  }
})

vi.mock('@/features/media-picker/picker/PickerBody', () => {
  return {
    PickerBody: () => {
      return null
    },
  }
})

vi.mock('@/features/tools/tool-download-section', () => {
  return {
    ToolDownloadSection: () => {
      return null
    },
  }
})

vi.mock('@/features/tools/mask/use-mask-renderer', () => {
  return {
    useMaskRenderer: () => {
      return { current: null }
    },
  }
})

vi.mock('@/features/tools/mask/use-mask-pointer', () => {
  return {
    useMaskPointer: () => {
      return {
        onPointerDown: mocks.pointerDown,
        onPointerMove: mocks.pointerMove,
        onPointerUp: mocks.pointerUp,
      }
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

class ResizeObserverMock {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const TEXT_FIELD_NAME = 'Text for area 1'
const TEXT_BUTTON_NAME = 'Edit text for area 1'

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

function stageContainer(): HTMLElement {
  const container = document.querySelector<HTMLElement>('[data-mask-stage] > div')

  if (container === null) {
    throw new Error('The mask stage is missing')
  }

  return container
}

function stageTransform(): string {
  return document.querySelector<HTMLElement>('[data-mask-stage-content]')?.style.transform ?? ''
}

function zoomText(): string {
  return document.querySelector('[data-mask-stage] [aria-live="polite"]')?.textContent ?? ''
}

async function openTextEditor(): Promise<HTMLElement> {
  openUploadEditor()
  render(<MaskEditMode />)

  const textButton = await screen.findByRole('button', { name: TEXT_BUTTON_NAME })

  fireEvent.click(textButton)

  return screen.findByRole('textbox', { name: TEXT_FIELD_NAME })
}

function closeTextFieldWithEnter(field: HTMLElement): void {
  fireEvent.keyDown(field, { key: 'Enter', metaKey: true })
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)

  Object.defineProperty(Element.prototype, 'setPointerCapture', {
    configurable: true,
    value: () => {},
  })

  Object.defineProperty(Element.prototype, 'releasePointerCapture', {
    configurable: true,
    value: () => {},
  })

  Object.defineProperty(Element.prototype, 'hasPointerCapture', {
    configurable: true,
    value: () => {
      return false
    },
  })

  mocks.pointerDown.mockReset()
  mocks.pointerMove.mockReset()
  mocks.pointerUp.mockReset()
})

afterEach(() => {
  cleanup()
  useMaskEditorStore.getState().close()
  vi.restoreAllMocks()
})

describe('mask text field locks the canvas', () => {
  it('keeps wheel and pinch zoom locked until the field closes', async () => {
    const field = await openTextEditor()
    const container = stageContainer()
    const before = zoomText()

    fireEvent.wheel(container, { deltaY: -100, clientX: 200, clientY: 200 })
    expect(zoomText()).toBe(before)

    fireEvent.wheel(container, { deltaY: -100, ctrlKey: true, clientX: 200, clientY: 200 })
    expect(zoomText()).toBe(before)

    closeTextFieldWithEnter(field)

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: TEXT_FIELD_NAME })).toBeNull()
    })

    fireEvent.wheel(container, { deltaY: -100, clientX: 200, clientY: 200 })
    expect(zoomText()).not.toBe(before)
  })

  it('keeps pointer pan locked until the field closes', async () => {
    const field = await openTextEditor()
    const container = stageContainer()
    const before = stageTransform()

    fireEvent.pointerDown(container, { button: 1, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(container, { pointerId: 1, clientX: 140, clientY: 130 })
    fireEvent.pointerUp(container, { pointerId: 1, clientX: 140, clientY: 130 })
    expect(stageTransform()).toBe(before)

    fireEvent.keyDown(field, { key: 'Escape', code: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: TEXT_FIELD_NAME })).toBeNull()
    })

    fireEvent.pointerDown(container, { button: 1, pointerId: 2, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(container, { pointerId: 2, clientX: 140, clientY: 130 })
    fireEvent.pointerUp(container, { pointerId: 2, clientX: 140, clientY: 130 })
    expect(stageTransform()).not.toBe(before)
  })

  it('ignores Space pan while the field is open and allows it after', async () => {
    const field = await openTextEditor()

    fireEvent.keyDown(document.body, { code: 'Space' })
    expect(stageContainer().className).not.toContain('cursor-grab')
    fireEvent.keyUp(document.body, { code: 'Space' })
    closeTextFieldWithEnter(field)

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: TEXT_FIELD_NAME })).toBeNull()
    })

    fireEvent.keyDown(document.body, { code: 'Space' })
    expect(stageContainer().className).toContain('cursor-grab')
    fireEvent.keyUp(document.body, { code: 'Space' })
  })

  it('ignores canvas pointer input while the field is open and resumes after', async () => {
    const field = await openTextEditor()
    const input = document.querySelector<HTMLElement>('[aria-label="Mask canvas input"]')

    if (input === null) {
      throw new Error('The mask canvas input is missing')
    }

    fireEvent.pointerDown(input, { button: 0, pointerId: 1, clientX: 20, clientY: 20 })
    expect(mocks.pointerDown).not.toHaveBeenCalled()

    closeTextFieldWithEnter(field)

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: TEXT_FIELD_NAME })).toBeNull()
    })

    fireEvent.pointerDown(input, { button: 0, pointerId: 2, clientX: 20, clientY: 20 })
    expect(mocks.pointerDown).toHaveBeenCalledTimes(1)
  })
})

describe('mask text field outside click', () => {
  it('unlocks wheel and pointer input after clicking outside the field', async () => {
    await openTextEditor()
    const container = stageContainer()
    const before = zoomText()
    const input = document.querySelector<HTMLElement>('[aria-label="Mask canvas input"]')

    if (input === null) {
      throw new Error('The mask canvas input is missing')
    }

    fireEvent.pointerDown(container, { button: 0, pointerId: 1, clientX: 40, clientY: 40 })
    fireEvent.click(container)

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: TEXT_FIELD_NAME })).toBeNull()
    })

    expect(useMaskEditorStore.getState().request).not.toBeNull()

    fireEvent.wheel(container, { deltaY: -100, clientX: 200, clientY: 200 })
    expect(zoomText()).not.toBe(before)

    fireEvent.pointerDown(input, { button: 0, pointerId: 2, clientX: 20, clientY: 20 })
    expect(mocks.pointerDown).toHaveBeenCalledTimes(1)
  })
})
