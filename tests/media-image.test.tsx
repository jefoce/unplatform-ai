// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MediaImage } from '@/ui/MediaImage'

function imageOf(container: HTMLElement): HTMLImageElement {
  const image = container.querySelector<HTMLImageElement>('img[alt="full"]')

  if (!image) {
    throw new Error('Main image not rendered')
  }

  return image
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('MediaImage', () => {
  it('shows the preview thumb while the original loads', () => {
    const { container } = render(
      <MediaImage src="/api/media/large?w=full" alt="full" fit="contain" previewSrc="/thumb.jpg" />,
    )

    expect(container.querySelector('img[aria-hidden="true"]')?.getAttribute('src')).toBe(
      '/thumb.jpg',
    )

    expect(container.querySelector('[data-media-placeholder="image"]')).toBeNull()
    expect(imageOf(container).style.opacity).toBe('0')
  })

  it('drops the preview and the cover once the original loads', () => {
    const { container } = render(
      <MediaImage
        src="/api/media/loaded?w=full"
        alt="full"
        fit="contain"
        previewSrc="/thumb.jpg"
      />,
    )

    fireEvent.load(imageOf(container))

    expect(container.querySelector('img[aria-hidden="true"]')).toBeNull()
    expect(container.querySelector('[data-media-placeholder="image"]')).toBeNull()
    expect(imageOf(container).style.opacity).toBe('')
  })

  it('drops the preview when the browser already decoded the image on mount', () => {
    // A cached image can finish before React attaches its load handler, so the
    // swap must read complete/naturalWidth instead of waiting for an event.
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1024)

    const { container } = render(
      <MediaImage
        src="/api/media/cached-early?w=full"
        alt="full"
        fit="contain"
        previewSrc="/thumb.jpg"
      />,
    )

    expect(container.querySelector('img[aria-hidden="true"]')).toBeNull()
    expect(imageOf(container).style.opacity).toBe('')
  })

  it('renders no image while the source is still empty', () => {
    const { container } = render(<MediaImage src="" alt="full" fit="contain" />)

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[data-media-placeholder="image"]')).not.toBeNull()
  })
})
