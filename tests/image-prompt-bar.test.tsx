/* eslint-disable max-lines -- prompt bar cases stay in one suite */

// @vitest-environment jsdom
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_IMAGE_PRESET_ID } from '@/core/presets/image'
import { SEEDREAM_5_LITE } from '@/core/presets/image/seedream/seedream-5-0-lite'
import type { UploadItem } from '@/core/schemas/upload-item'
import { PromptField } from '@/features/generator/prompt/PromptField'
import { imageDefaults } from '@/features/image-generator/image-draft'
import { ImageCountStepper } from '@/features/image-generator/ImageCountStepper'
import { ImagePromptBar } from '@/features/image-generator/ImagePromptBar'
import { currentImagePreset } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { IMAGE_MAX_ACTIVE } from '../src/core/constants'
import { required } from './helpers/required'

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

const mocks = vi.hoisted(() => {
  return {
    submit: vi.fn(),
    estimate: {
      usd: 0.02,
      listPrice: null as number | null,
      isApproximate: true,
      isLoading: false,
    },
    estimateEnabled: false,
    provider: { isKeyMissing: false, isReady: true, reason: null as string | null },
  }
})

vi.mock('@/features/generator/use-provider-ready', () => {
  return {
    useProviderReady: () => {
      return mocks.provider
    },
  }
})

vi.mock('@/features/image-generator/ImageReferences', () => {
  return {
    ImageReferences: () => {
      return null
    },
  }
})

vi.mock('@/features/image-generator/use-image-estimate', () => {
  return {
    useImageEstimate: (isEnabled: boolean) => {
      mocks.estimateEnabled = isEnabled

      return mocks.estimate
    },
  }
})

vi.mock('@/features/image-generator/use-image-submit', () => {
  return {
    useImageSubmit: () => {
      return { submit: mocks.submit, isSubmitting: false }
    },
  }
})

vi.mock('@/features/generator/model/ModelPicker', () => {
  return {
    ModelPicker: () => {
      return null
    },
  }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

interface StepperHarnessProps {
  initial: number
  max: number
}

function StepperHarness(props: StepperHarnessProps) {
  const [count, setCount] = useState(props.initial)

  return <ImageCountStepper count={count} max={props.max} onChange={setCount} />
}

const APPLIED_REFERENCE: UploadItem = {
  id: 'ref-1',
  source: 'file',
  kind: 'image',
  mime: 'image/png',
  ext: 'png',
  originalName: 'ref.png',
  sizeBytes: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
}

function runNextFrame(callback: FrameRequestCallback): number {
  return window.setTimeout(() => {
    callback(0)
  }, 0)
}

function cancelNextFrame(id: number): void {
  window.clearTimeout(id)
}

beforeEach(() => {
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

  mocks.submit.mockReset()
  mocks.estimate = { usd: 0.02, listPrice: null, isApproximate: true, isLoading: false }
  mocks.estimateEnabled = false
  mocks.provider = { isKeyMissing: false, isReady: true, reason: null }

  const preset = currentImagePreset(DEFAULT_IMAGE_PRESET_ID)

  useImageGeneratorStore.setState({
    ...imageDefaults(preset),
    presetId: preset.id,
    prompt: '',
    references: [],
    uploadsById: {},
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ImageCountStepper', () => {
  it('steps up, down and stops at the max', () => {
    render(<StepperHarness initial={9} max={10} />)

    expect(required(screen.getByText('9').closest('div'), 'count stepper').className).toContain(
      'text-sm',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Increase image count' }))

    expect(screen.getByText('10')).toBeTruthy()
    expect(screen.getByText('/10')).toBeTruthy()

    const increase = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Increase image count',
    })

    expect(increase.disabled).toBe(true)
    expect(increase.title).toBe('At most 10 images')

    for (let step = 10; step > 1; step -= 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Decrease image count' }))
    }

    expect(screen.getByText('1')).toBeTruthy()

    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Decrease image count' }).disabled,
    ).toBe(true)
  })

  it('shows the current count in the stepper tooltip', async () => {
    render(<StepperHarness initial={3} max={10} />)

    const stepper = required(screen.getByText('3').closest('div'), 'count stepper')

    fireEvent.focus(stepper)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Count: 3')
  })

  it('caps the stepper at the Muse Image 2 preset maximum of 10', () => {
    useImageGeneratorStore.setState({
      presetId: 'muse-image-2',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      seed: null,
      prompt: '',
    })

    render(<ImagePromptBar activeCount={0} />)

    const increase = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Increase image count',
    })

    for (let step = 1; step < 10; step += 1) {
      fireEvent.click(increase)
    }

    expect(screen.getByText('10')).toBeTruthy()
    expect(screen.getByText('/10')).toBeTruthy()
    expect(increase.disabled).toBe(true)
    expect(increase.title).toBe('At most 10 images')
  })
})

describe('ImagePromptBar provider lock', () => {
  it('disables Generate with the key reason from the shared provider check', async () => {
    mocks.provider = {
      isKeyMissing: true,
      isReady: false,
      reason: 'Add your OpenRouter key in Settings.',
    }

    act(() => {
      useImageGeneratorStore.setState({ prompt: 'a cat' })
    })

    render(<ImagePromptBar activeCount={0} />)

    const button = screen.getByRole<HTMLButtonElement>('button', { name: /Generate/ })

    expect(button.disabled).toBe(true)

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Add your OpenRouter key in Settings.',
    )
  })
})

describe('ImagePromptBar active limit', () => {
  it('disables Generate before the server returns 429', async () => {
    act(() => {
      useImageGeneratorStore.setState({ prompt: 'a cat' })
    })

    render(<ImagePromptBar activeCount={IMAGE_MAX_ACTIVE} />)

    const button = screen.getByRole<HTMLButtonElement>('button', { name: /Generate/ })

    expect(button.disabled).toBe(true)

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe(
      `${IMAGE_MAX_ACTIVE} images already generating. Wait for one to finish.`,
    )
  })
})

describe('ImagePromptBar validation', () => {
  it('disables Generate with the first validation reason and enables it after typing', async () => {
    render(<ImagePromptBar activeCount={0} />)

    const button = screen.getByRole('button', { name: /Generate/ })

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByLabelText('1 prompt warnings')).toBeNull()
    expect(document.querySelector('[data-error-indicator]')).toBeNull()
    expect(within(button).getByText('≈ $0.02')).toBeTruthy()
    expect(mocks.estimateEnabled).toBe(true)

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Prompt is required')

    act(() => {
      useImageGeneratorStore.setState({ prompt: 'a cat' })
    })

    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: /Generate/ }).disabled).toBe(
        false,
      )
    })
  })

  it('shows the prompt error badge after typing and clearing the prompt', async () => {
    render(<ImagePromptBar activeCount={0} />)

    expect(document.querySelector('[data-error-indicator]')).toBeNull()

    act(() => {
      useImageGeneratorStore.setState({ prompt: 'a cat' })
    })

    await waitFor(() => {
      expect(document.querySelector('[data-error-indicator]')).toBeNull()
    })

    act(() => {
      useImageGeneratorStore.setState({ prompt: '' })
    })

    await waitFor(() => {
      expect(document.querySelector('[data-error-indicator]')).not.toBeNull()
    })
  })
})

describe('image prompt warnings', () => {
  it('shows only warnings under the prompt, never blocking errors', async () => {
    render(<ImagePromptBar activeCount={0} />)

    const button = screen.getByRole<HTMLButtonElement>('button', { name: /Generate/ })

    expect(screen.queryByLabelText(/prompt warnings/)).toBeNull()

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Prompt is required')
  })

  it('overlays the issue inside the prompt area without adding a layout row', () => {
    act(() => {
      useImageGeneratorStore.setState({ prompt: 'x'.repeat(5001) })
    })

    render(<ImagePromptBar activeCount={0} />)

    const chip = screen.getByLabelText('1 prompt warnings')
    const wrapper = required(chip.closest('[data-image-prompt-input]'), 'prompt wrapper')
    const overlay = required(chip.closest('[data-prompt-overlay]'), 'prompt overlay')
    const controls = required(wrapper.parentElement, 'prompt controls')

    expect(overlay.className).toContain('absolute')
    expect(overlay.className).toContain('right-1')
    expect(overlay.className).toContain('bottom-3')
    expect(chip.className).toContain('pointer-events-auto')
    expect(wrapper.className).toContain('relative')
    expect(wrapper.contains(screen.getByRole('textbox', { name: 'Prompt' }))).toBe(true)
    // Item A restores the liquid rim as the first child of the prompt controls.
    expect(controls.children).toHaveLength(3)

    expect(required(controls.children[0], 'liquid rim').matches('[data-liquid-generate]')).toBe(
      true,
    )

    expect(required(controls.children[1], 'prompt wrapper')).toBe(wrapper)

    expect(required(controls.children[2], 'prompt row')).toBe(
      required(controls.querySelector('[data-landmark="prompt-row"]'), 'prompt row'),
    )
  })
})

describe('ImagePromptBar price', () => {
  it('keeps the final price alone without a discount', () => {
    act(() => {
      useImageGeneratorStore.setState({ prompt: 'a cat' })
    })

    render(<ImagePromptBar activeCount={0} />)

    const button = screen.getByRole('button', { name: /Generate/ })
    const final = required(button.querySelector('[data-price-final]'), 'final price')

    expect(final.textContent).toBe('≈ $0.02')
    expect(button.querySelector('[data-price-list]')).toBeNull()

    expect(
      required(button.querySelector('[data-action-label]'), 'action label').className,
    ).toContain('whitespace-nowrap')
  })

  it('shows the struck list with the final price at one size', () => {
    mocks.estimate = { usd: 0.02, listPrice: 0.05, isApproximate: true, isLoading: false }

    act(() => {
      useImageGeneratorStore.setState({ prompt: 'a cat' })
    })

    render(<ImagePromptBar activeCount={0} />)

    const button = screen.getByRole('button', { name: /Generate/ })

    const final = required(button.querySelector('[data-price-final]'), 'final price')
    const list = required(button.querySelector('[data-price-list]'), 'struck list price')

    expect(final.textContent).toBe('≈ $0.02')
    expect(list.textContent).toBe('$0.05')
    expect(list.textContent).not.toContain('≈')
    expect(list.className).toContain('line-through')
    expect(list.className).not.toContain('text-xxs')
  })

  it('skips the estimate when a setting is invalid', () => {
    act(() => {
      useImageGeneratorStore.setState({ count: 99 })
    })

    render(<ImagePromptBar activeCount={0} />)

    expect(mocks.estimateEnabled).toBe(false)
  })
})

describe('image prompt mentions', () => {
  it('pastes a copied video prompt as clean text', async () => {
    render(<ImagePromptBar activeCount={0} />)

    const editor = screen.getByRole('textbox', { name: 'Prompt' })

    fireEvent.click(editor)
    editor.focus()

    fireEvent.paste(editor, {
      clipboardData: {
        files: [],
        types: ['text/plain'],
        getData: () => {
          return '@[Image 1](image_1) a cat'
        },
      },
    })

    await waitFor(() => {
      expect(useImageGeneratorStore.getState().prompt).toBe('@Image 1 a cat')
    })
  })

  it('uses the plain paste path when clipboard files is a non-empty array-like', async () => {
    render(<ImagePromptBar activeCount={0} />)

    const editor = screen.getByRole('textbox', { name: 'Prompt' })

    fireEvent.click(editor)
    editor.focus()

    const files = Object.defineProperty({}, 'length', { value: 1 }) as unknown as FileList

    class FakeClipboardEvent extends Event {
      clipboardData: unknown

      constructor(type: string, init: { clipboardData: unknown }) {
        super(type, { bubbles: true, cancelable: true })
        this.clipboardData = init.clipboardData
      }
    }

    vi.stubGlobal('ClipboardEvent', FakeClipboardEvent)

    const pasteEvent = new FakeClipboardEvent('paste', {
      clipboardData: {
        files,
        types: ['text/plain'],
        getData: () => {
          return '[Image 1] copied'
        },
      },
    })

    editor.dispatchEvent(pasteEvent)

    await waitFor(() => {
      expect(useImageGeneratorStore.getState().prompt).toBe('[Image 1] copied')
    })
  })
})

describe('prompt submit key', () => {
  it('submits on Cmd+Enter and keeps plain Enter for a newline', async () => {
    const handleSubmit = vi.fn()

    render(
      <PromptField
        value=""
        onChange={vi.fn()}
        onSubmit={handleSubmit}
        isInline
        isReferences={false}
      />,
    )

    const editor = screen.getByRole('textbox', { name: 'Prompt' })

    fireEvent.keyDown(editor, { key: 'Enter', metaKey: true })

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledTimes(1)
    })

    fireEvent.keyDown(editor, { key: 'Enter' })

    expect(handleSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('external prompt sync', () => {
  it('commits an external prompt that lands during a stale onChange echo', async () => {
    vi.stubGlobal('requestAnimationFrame', runNextFrame)

    vi.stubGlobal('cancelAnimationFrame', cancelNextFrame)

    render(<ImagePromptBar activeCount={0} />)

    act(() => {
      useImageGeneratorStore.setState({ prompt: 'Image 1 is the photo to edit.' })
    })

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Prompt' }).textContent).toContain('Image 1')
    })

    act(() => {
      useImageGeneratorStore.setState({
        prompt: 'Image 1 is the photo to edit.\nArea 1 (center): applied prompt',
        references: ['ref-1'],
        uploadsById: { 'ref-1': APPLIED_REFERENCE },
      })
    })

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Prompt' }).textContent).toContain('Area 1')
    })
  })
})

describe('image count stepper visibility', () => {
  it('renders on every model and caps at four images', () => {
    render(<ImagePromptBar activeCount={0} />)

    const increase = screen.getByRole('button', { name: 'Increase image count' })

    for (let step = 1; step < 4; step += 1) {
      fireEvent.click(increase)
    }

    expect(screen.getByText('4')).toBeTruthy()
    expect(screen.getByText('/4')).toBeTruthy()
    expect(increase.disabled).toBe(true)
    expect(increase.title).toBe('At most 4 images')
  })

  it('is hidden in mask mode and returns when the mask is cleared', () => {
    const preset = currentImagePreset(SEEDREAM_5_LITE.id)

    act(() => {
      useImageGeneratorStore.setState({ ...imageDefaults(preset), presetId: preset.id })
    })

    render(<ImagePromptBar activeCount={0} />)

    expect(screen.getByRole('button', { name: 'Increase image count' })).toBeTruthy()

    act(() => {
      useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })
    })

    expect(screen.queryByRole('button', { name: 'Increase image count' })).toBeNull()

    act(() => {
      useImageGeneratorStore.setState({ maskPrimaryImageId: null })
    })

    expect(screen.getByRole('button', { name: 'Increase image count' })).toBeTruthy()
  })
})
