// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { HistoryModalVersion } from '@/features/history/list/HistoryModalVersion'

const VERSION: EditVersion = {
  id: 'version-1',
  parentId: null,
  toolId: 'upscale',
  file: 'edits/record-1/version-1.png',
  width: 4096,
  height: 2048,
  hasAlpha: false,
  label: 'Original',
  createdAt: '2026-01-01T00:00:00.000Z',
  status: 'completed',
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function preview() {
  return (
    <span
      data-blur-preview
      className="pointer-events-none absolute inset-0 size-full object-cover"
    />
  )
}

function renderVersion(isMediaHidden: boolean) {
  return render(
    <HistoryModalVersion
      recordId="record-1"
      recordKind="image"
      version={VERSION}
      overlay={preview()}
      isMediaHidden={isMediaHidden}
    />,
  )
}

describe('blur preview box', () => {
  it('paints the preview inside the media box, not over the stage', () => {
    const { container } = renderVersion(true)
    const box = container.querySelector('[data-media-box]')
    const image = container.querySelector('[data-blur-preview]')

    expect(box).not.toBeNull()
    expect(image).not.toBeNull()
    expect(image?.parentElement).toBe(box)
  })

  it('uses the media fit for the preview and the media', () => {
    const { container } = renderVersion(true)
    const media = container.querySelector('img[alt="Original"]')
    const image = container.querySelector('[data-blur-preview]')

    expect(media?.className).toContain('object-cover')
    expect(image?.className).toContain('object-cover')
  })

  it('hides the media under the visible preview', () => {
    const { container } = renderVersion(true)
    const content = container.querySelector('[data-media-content]') as HTMLElement

    expect(content.style.visibility).toBe('hidden')
  })

  it('keeps the media visible when no preview is shown', () => {
    const { container } = renderVersion(false)
    const content = container.querySelector('[data-media-content]') as HTMLElement

    expect(content.style.visibility).toBe('')
  })
})
