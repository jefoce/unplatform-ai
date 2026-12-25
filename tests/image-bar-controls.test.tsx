// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { ImagePromptControls } from '@/features/image-generator/ImagePromptControls'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closeMediaPicker, useMediaPickerStore } from '@/features/media-picker/picker/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { Observer } from './helpers/history'
import { required } from './helpers/required'

const mocks = vi.hoisted(() => {
  return {
    confirm: vi.fn(async () => {
      return true
    }),
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

vi.hoisted(() => {
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => {
        return { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
      },
    })
  }
})

vi.mock('@/lib/api/catalog', () => {
  return {
    useCatalog: () => {
      return { catalog: undefined, isLoading: false, isValidating: false }
    },
    refreshCatalog: vi.fn(async () => {}),
    useModelEntry: () => {
      return null
    },
  }
})

const PRESET = SEEDREAM_5_FLASH

function handleSubmit(): void {}

function upload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 1,
    createdAt: new Date(0).toISOString(),
  }
}

beforeEach(() => {
  mocks.confirm.mockClear()
  vi.stubGlobal('ResizeObserver', Observer)

  Range.prototype.getBoundingClientRect = () => {
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect
  }

  Range.prototype.getClientRects = () => {
    return {
      length: 0,
      item: () => {
        return null
      },
    } as unknown as DOMRectList
  }

  vi.stubGlobal('matchMedia', () => {
    return { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
  })

  useImageGeneratorStore.setState({
    presetId: PRESET.id,
    prompt: '',
    count: 1,
    seed: null,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: PRESET.defaultBackground,
    maskPrimaryImageId: null,
  })

  closeMediaPicker()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('image bar controls', () => {
  it('gives every control the same height, background and text size', () => {
    const { container } = render(
      <ImagePromptControls
        preset={PRESET}
        onSubmit={handleSubmit}
        warnings={[]}
        error={undefined}
        generate={null}
        priceHint={null}
        quote={null}
      />,
    )

    const row = required(container.querySelector('[data-image-controls]'), 'image control row')

    const controls = Array.from(row.children).filter((node) => {
      return node.tagName !== 'SPAN'
    })

    expect(controls.length).toBe(9)
    expect(screen.getByRole('button', { name: 'Mask' })).toBe(controls[0])
    expect(screen.getByRole('button', { name: 'Make in 3D' })).toBe(controls[1])
    expect(screen.getByRole('button', { name: 'Add references' })).toBe(controls[2])
    expect(controls).toContain(screen.getByRole('button', { name: /^Background:/ }))

    expect(controls).toContain(
      required(container.querySelector('[data-demo-image-count]'), 'count stepper'),
    )

    expect(screen.queryByRole('button', { name: 'Random' })).toBeNull()

    for (const control of controls) {
      expect(control.className).toMatch(/\b(?:h|size)-8\b/)
      expect(control.className).toContain('rounded-control')
      expect(control.className).toMatch(/glass-control|bg-\[color-mix/)
      expect(control.className).toContain('text-sm')
    }
  })

  it('marks the mask button active while a primary is chosen', () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    render(
      <ImagePromptControls
        preset={PRESET}
        onSubmit={handleSubmit}
        warnings={[]}
        error={undefined}
        generate={null}
        priceHint={null}
        quote={null}
      />,
    )

    expect(screen.getByRole('button', { name: 'Mask' }).getAttribute('data-mask-active')).toBe(
      'true',
    )
  })

  it('opens the reference picker outside mask mode', () => {
    render(
      <ImagePromptControls
        preset={PRESET}
        onSubmit={handleSubmit}
        warnings={[]}
        error={undefined}
        generate={null}
        priceHint={null}
        quote={null}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add references' }))

    expect(useMediaPickerStore.getState().request?.openerKey).toBe('image:references')
  })
})

describe('mask mode buttons', () => {
  it('opens the mask picker and asks to replace the current mask on pick', async () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    render(
      <ImagePromptControls
        preset={PRESET}
        onSubmit={handleSubmit}
        warnings={[]}
        error={undefined}
        generate={null}
        priceHint={null}
        quote={null}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Mask' }))

    const request = required(useMediaPickerStore.getState().request, 'mask picker request')

    expect(request.openerKey).toBe('image:mask:primary')
    expect(request.mode.kind).toBe('pick')

    const mode = request.mode

    if (mode.kind !== 'pick') {
      throw new Error('expected the mask picker to pick one item')
    }

    await act(async () => {
      mode.onPick(upload('next'))
    })

    expect(mocks.confirm).toHaveBeenCalledWith({
      title: 'Replace the current mask?',
      message: 'Its areas, references and prompt will be cleared.',
      confirmLabel: 'Replace',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })
  })

  it('keeps both buttons enabled and confirms before replacing the mask', async () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    render(
      <ImagePromptControls
        preset={PRESET}
        onSubmit={handleSubmit}
        warnings={[]}
        error={undefined}
        generate={null}
        priceHint={null}
        quote={null}
      />,
    )

    const addButton = screen.getByRole('button', { name: 'Add references' })
    const maskButton = screen.getByRole('button', { name: 'Mask' })

    expect(addButton.getAttribute('aria-disabled')).toBeNull()
    expect(maskButton.getAttribute('aria-disabled')).toBeNull()

    fireEvent.click(addButton)

    const request = required(useMediaPickerStore.getState().request, 'reference picker request')

    expect(request.openerKey).toBe('image:references')
    expect(request.mode.kind).toBe('toggle')

    const mode = request.mode

    if (mode.kind !== 'toggle') {
      throw new Error('expected the reference picker to toggle references')
    }

    await act(async () => {
      mode.onAdd(upload('reference'))
    })

    expect(mocks.confirm).toHaveBeenCalledWith({
      title: 'Replace the mask with a reference?',
      message: 'The mask and its areas will be removed.',
      confirmLabel: 'Replace',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })
  })
})
