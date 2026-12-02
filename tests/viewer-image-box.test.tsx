// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryModalMedia } from '@/features/history/list/HistoryModalMedia'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

import { imageItemsOf } from './helpers/image-history'
import { required } from './helpers/required'

const OUTPUT_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3401'

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const base = required(imageItemsOf([OUTPUT_ID])[0], 'image item')

function renderMedia(item: typeof base) {
  const { container } = render(
    <HistoryModalMedia
      item={item}
      nav={{ hasPrevious: false, hasNext: false, onPrevious: vi.fn(), onNext: vi.fn() }}
      toolbar={null}
      backdrop={{ kind: 'gradient', seed: item.id }}
      onCancel={vi.fn()}
    />,
  )

  const box = required(container.querySelector<HTMLElement>('[style*="aspect-ratio"]'), 'media box')
  const image = required(box.querySelector('img:not([aria-hidden="true"])'), 'image')

  return { box, image }
}

function ratioOf(width: number, height: number): string {
  return `${String(width / height)} / 1`
}

beforeEach(() => {
  useHistoryViewerStore.getState().close()
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('viewer image box', () => {
  it.each([
    ['3:2', 1024, 768],
    ['portrait', 768, 1024],
    ['landscape', 1600, 900],
  ])('matches a %s image and covers it', (_, width, height) => {
    const item = { ...base, width, height }
    const { box, image } = renderMedia(item)

    expect(box.style.aspectRatio).toBe(ratioOf(width, height))
    expect(box.className).toContain('rounded-card')
    expect(image.className).toContain('size-full')
    expect(image.className).toContain('object-cover')
    expect(image.getAttribute('alt')).toBe(item.prompt)
  })
})

describe('viewer image preview thumb', () => {
  it('fetches no second thumb when the viewer opened without a grid placeholder', () => {
    useHistoryViewerStore.getState().navigate(OUTPUT_ID)

    const { box } = renderMedia(base)

    expect(box.querySelector('img[aria-hidden="true"]')).toBeNull()
  })

  it('paints the cached grid thumb when the tile passed one', () => {
    useHistoryViewerStore.getState().open(OUTPUT_ID, '/api/thumbs/grid-640.webp')

    const { box } = renderMedia(base)

    expect(box.querySelector('img[aria-hidden="true"]')?.getAttribute('src')).toBe(
      '/api/thumbs/grid-640.webp',
    )
  })
})
