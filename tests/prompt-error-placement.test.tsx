// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ValidationIssue } from '@/core/validation/common'
import { ImagePromptControls } from '@/features/image-generator/ImagePromptControls'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closeMediaPicker } from '@/features/media-picker/picker/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { Observer } from './helpers/history'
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

const { PromptField } = await import('@/features/generator/prompt/PromptField')

const WARNING: ValidationIssue = { type: 'text', text: 'Reference 1 is old' }

const handleNoop = () => {}

function beforeImageControls(): void {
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

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    prompt: '',
    count: 1,
    seed: null,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: SEEDREAM_5_FLASH.defaultBackground,
    maskPrimaryImageId: null,
  })

  closeMediaPicker()
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('prompt field error placement', () => {
  it('shows the generation error inside the video prompt card footer', () => {
    const { container } = render(
      <PromptField
        value=""
        onChange={handleNoop}
        onSubmit={handleNoop}
        error="Prompt is required"
      />,
    )

    const card = required(container.querySelector('[data-prompt-card]'), 'prompt card')
    const footer = required(card.querySelector('[data-prompt-footer]'), 'prompt footer')
    const slot = required(footer.querySelector('[data-prompt-error]'), 'prompt error slot')

    expect(slot.querySelector('[data-error-indicator]')).not.toBeNull()
  })

  it('shows the image bar error inside the prompt field beside its warnings', () => {
    beforeImageControls()

    const { container } = render(
      <ImagePromptControls
        preset={SEEDREAM_5_FLASH}
        onSubmit={handleNoop}
        warnings={[WARNING]}
        generate={<div data-generate-slot />}
        priceHint={null}
        quote={null}
        error="Reference 1 is missing."
      />,
    )

    const field = required(container.querySelector('[data-image-prompt-input]'), 'prompt field')
    const generateSlot = required(container.querySelector('[data-generate-slot]'), 'generate slot')

    expect(field.querySelector('[data-prompt-error] [data-error-indicator]')).not.toBeNull()
    expect(generateSlot.querySelector('[data-error-indicator]')).toBeNull()
  })
})
