// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BlurPreviewContent } from '@/features/generator/generate/BlurPreviewContent'
import { BlurPreviewLayer } from '@/features/generator/generate/BlurPreviewLayer'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import type { BlurPreviewState } from '@/features/tools/use-blur-preview'

const IMAGE = 'data:image/png;base64,photo'
const DEPTH = 'data:image/png;base64,depth'

const PREVIEW: BlurPreviewState = {
  image: IMAGE,
  depth: DEPTH,
  focusDepth: 40,
  isRunning: false,
  error: null,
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
    expect(photo?.getAttribute('style')).toContain('transition-duration: 200ms')
  })
})
