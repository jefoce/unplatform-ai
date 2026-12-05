// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RetryImage } from '@/ui/RetryImage'

const RETRY_DELAY_MS = 1000

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function imageOf(container: HTMLElement): HTMLImageElement {
  const image = container.querySelector('img')

  if (!image) {
    throw new Error('Image not rendered')
  }

  return image
}

describe('RetryImage', () => {
  it('shows the neutral cover and hides the image until it loads', () => {
    const { container } = render(<RetryImage src="/api/thumbs/a?w=32" alt="" />)

    expect(container.querySelector('[data-media-placeholder="image"]')).not.toBeNull()
    expect(imageOf(container).style.opacity).toBe('0')
  })

  it('keeps the checker visible behind the cover of an alpha image', () => {
    const { container } = render(<RetryImage src="/alpha.png" alt="" hasCheckerBackdrop />)
    const cover = container.querySelector('[data-media-placeholder="image"]')

    expect(cover).not.toBeNull()
    expect(cover?.className).toContain('bg-transparent')
  })

  it('retries once after a second with a cache-busting query', () => {
    const { container } = render(<RetryImage src="/thumb.jpg" alt="" />)

    fireEvent.error(imageOf(container))

    act(() => {
      vi.advanceTimersByTime(RETRY_DELAY_MS)
    })

    expect(imageOf(container).getAttribute('src')).toBe('/thumb.jpg?retry=1')
  })

  it('keeps the cover with the hint after the retry also fails', () => {
    const { container } = render(<RetryImage src="/thumb.jpg" alt="" />)

    fireEvent.error(imageOf(container))

    act(() => {
      vi.advanceTimersByTime(RETRY_DELAY_MS)
    })

    fireEvent.error(imageOf(container))

    expect(container.querySelector('img')).toBeNull()

    const cover = container.querySelector('[data-media-placeholder="image"]')

    expect(cover).not.toBeNull()
    expect(cover?.getAttribute('title')).toBe("Can't load")
  })

  it('reveals the image after it loads', () => {
    const { container } = render(<RetryImage src="/thumb.jpg" alt="" />)

    fireEvent.load(imageOf(container))

    expect(imageOf(container).style.opacity).toBe('')
  })

  it('drops the cover once the image loads', () => {
    const { container } = render(<RetryImage src="/api/thumbs/cover-drop?w=32" alt="" />)

    fireEvent.load(imageOf(container))

    expect(container.querySelector('[data-media-placeholder="image"]')).toBeNull()
  })

  it('paints a cached URL at once when it mounts again', () => {
    const src = '/api/thumbs/cached?w=64'
    const first = render(<RetryImage src={src} alt="" />)

    fireEvent.load(imageOf(first.container))
    first.unmount()

    const second = render(<RetryImage src={src} alt="" />)

    expect(second.container.querySelector('[data-media-placeholder="image"]')).toBeNull()
    expect(imageOf(second.container).style.opacity).toBe('')
  })

  it('resets the retry after a source change', () => {
    const { container, rerender } = render(<RetryImage src="/first.jpg" alt="" />)

    fireEvent.error(imageOf(container))

    act(() => {
      vi.advanceTimersByTime(RETRY_DELAY_MS)
    })

    rerender(<RetryImage src="/second.jpg" alt="" />)
    fireEvent.error(imageOf(container))

    act(() => {
      vi.advanceTimersByTime(RETRY_DELAY_MS)
    })

    expect(imageOf(container).getAttribute('src')).toBe('/second.jpg?retry=1')
  })

  it('shows the provided placeholder instead of the neutral cover when it fails', () => {
    const { container } = render(
      <RetryImage src="/thumb.jpg" alt="" placeholder={<span data-testid="placeholder" />} />,
    )

    fireEvent.error(imageOf(container))

    act(() => {
      vi.advanceTimersByTime(RETRY_DELAY_MS)
    })

    fireEvent.error(imageOf(container))

    expect(container.querySelector('[data-testid="placeholder"]')).not.toBeNull()
    expect(container.querySelector('[data-media-placeholder]')).toBeNull()
  })
})

describe('RetryImage with an empty source', () => {
  it('renders no image while the source is still empty', () => {
    const { container } = render(<RetryImage src="" alt="" />)

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[data-media-placeholder="image"]')).not.toBeNull()
  })

  it('renders the provided placeholder while the source is still empty', () => {
    const { container } = render(
      <RetryImage src="" alt="" placeholder={<span data-testid="placeholder" />} />,
    )

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[data-testid="placeholder"]')).not.toBeNull()
  })
})
