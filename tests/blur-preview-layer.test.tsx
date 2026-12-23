// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BlurPreviewContent } from '@/features/generator/generate/BlurPreviewContent'
import { BlurPreviewLayer } from '@/features/generator/generate/BlurPreviewLayer'
import type { BlurPreviewState } from '@/features/tools/blur-preview-state'
import {
  BLUR_DOTS_FADE_MS,
  BLUR_PHOTO_CROSSFADE_MS,
  useBlurPreviewStore,
} from '@/features/tools/blur-preview-store'

const IMAGE = 'data:image/png;base64,photo'
const DEPTH = 'data:image/png;base64,depth'

const PREVIEW: BlurPreviewState = {
  image: IMAGE,
  depth: DEPTH,
  focusDepth: 40,
  isRunning: false,
  error: null,
  missingModelIds: [],
}

function dimmedOf(container: HTMLElement): string | null {
  const photo = container.querySelector('[data-blur-photo]')

  return photo === null ? null : photo.getAttribute('data-blur-photo-dimmed')
}

describe('blur preview layer', () => {
  beforeEach(() => {
    useBlurPreviewStore.getState().clear()
  })

  afterEach(() => {
    cleanup()
    useBlurPreviewStore.getState().clear()
  })

  it('keeps the alpha checker on the photo, never on a full-size layer', () => {
    const { container } = render(<BlurPreviewContent preview={PREVIEW} focus={null} hasAlpha />)
    const photo = container.querySelector('[data-blur-photo]')

    expect(container.querySelector('[data-alpha-checker]')).toBeNull()
    expect(photo?.getAttribute('style')).toContain('repeating-conic-gradient')
  })

  it('fits the bar photo with contain and the modal photo with cover', () => {
    const barPhoto = render(
      <BlurPreviewContent preview={PREVIEW} focus={null} hasAlpha={false} />,
    ).container.querySelector('[data-blur-photo]')

    expect(barPhoto?.className).toContain('object-contain')

    cleanup()

    const modal = render(
      <BlurPreviewLayer
        image={IMAGE}
        depth={DEPTH}
        focusDepth={40}
        focus={null}
        hasAlpha={false}
        isContain={false}
      />,
    )

    const modalPhoto = modal.container.querySelector('[data-blur-photo]')

    expect(modalPhoto?.className).toContain('object-cover')
  })

  it('shows the dots and dims the photo only while the focus is active', () => {
    const { container } = render(
      <BlurPreviewContent preview={PREVIEW} focus={20} hasAlpha={false} />,
    )

    expect(container.querySelector('[data-blur-dots]')).toBeNull()
    expect(dimmedOf(container)).toBe('false')

    act(() => {
      useBlurPreviewStore.getState().showDots(20)
    })

    const photo = container.querySelector('[data-blur-photo]')

    expect(container.querySelector('[data-blur-dots]')).not.toBeNull()
    expect(dimmedOf(container)).toBe('true')
    expect(photo?.getAttribute('style')).toContain('brightness(0.35)')
  })

  it('crossfades the photo back and switches at once under reduced motion', () => {
    const { container } = render(
      <BlurPreviewContent preview={PREVIEW} focus={20} hasAlpha={false} />,
    )

    const photo = container.querySelector('[data-blur-photo]')

    expect(photo?.className).toContain('transition-[filter]')
    expect(photo?.className).toContain('motion-reduce:transition-none')

    expect(photo?.getAttribute('style')).toContain(
      `transition-duration: ${String(BLUR_PHOTO_CROSSFADE_MS)}ms`,
    )

    expect(photo?.getAttribute('style')).toContain(
      `transition-delay: ${String(BLUR_DOTS_FADE_MS)}ms`,
    )
  })
})

function stubReducedMotion(isReduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    return {
      matches: isReduced,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
  })
}

describe('blur dots fade', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    stubReducedMotion(false)
    useBlurPreviewStore.getState().clear()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    useBlurPreviewStore.getState().clear()
  })

  it('keeps the dots mounted through the fade and unmounts after it', () => {
    const { container } = render(
      <BlurPreviewContent preview={PREVIEW} focus={20} hasAlpha={false} />,
    )

    act(() => {
      useBlurPreviewStore.getState().showDots(20)
    })

    act(() => {
      useBlurPreviewStore.getState().hideDots()
    })

    const fading = container.querySelector('[data-blur-dots]')

    expect(fading).not.toBeNull()
    expect(fading?.getAttribute('style')).toContain('opacity: 0')

    act(() => {
      vi.advanceTimersByTime(BLUR_DOTS_FADE_MS - 1)
    })

    expect(container.querySelector('[data-blur-dots]')).not.toBeNull()

    act(() => {
      vi.advanceTimersByTime(1)
    })

    expect(container.querySelector('[data-blur-dots]')).toBeNull()
  })

  it('waits for the dot fade before it crossfades the photo back', () => {
    const { container } = render(
      <BlurPreviewContent preview={PREVIEW} focus={20} hasAlpha={false} />,
    )

    const styleOf = (): string | null | undefined => {
      return container.querySelector('[data-blur-photo]')?.getAttribute('style')
    }

    expect(styleOf()).toContain(`transition-delay: ${String(BLUR_DOTS_FADE_MS)}ms`)

    act(() => {
      useBlurPreviewStore.getState().showDots(20)
    })

    expect(dimmedOf(container)).toBe('true')
    expect(styleOf()).toContain('transition-delay: 0ms')

    act(() => {
      useBlurPreviewStore.getState().hideDots()
    })

    expect(dimmedOf(container)).toBe('false')
    expect(styleOf()).toContain(`transition-delay: ${String(BLUR_DOTS_FADE_MS)}ms`)

    expect(styleOf()).toContain(`transition-duration: ${String(BLUR_PHOTO_CROSSFADE_MS)}ms`)
  })

  it('drops the dots at once under reduced motion', () => {
    stubReducedMotion(true)

    const { container } = render(
      <BlurPreviewContent preview={PREVIEW} focus={20} hasAlpha={false} />,
    )

    act(() => {
      useBlurPreviewStore.getState().showDots(20)
    })

    act(() => {
      useBlurPreviewStore.getState().hideDots()
    })

    expect(container.querySelector('[data-blur-dots]')).toBeNull()
  })
})
