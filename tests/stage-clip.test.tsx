// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MediaStage } from '@/ui/MediaStage'
import { ZoomLayer } from '@/ui/ZoomLayer'

function renderStage() {
  return render(
    <MediaStage backdrop={{ kind: 'image', src: '/api/media/edits/r/v' }}>
      <ZoomLayer resetKey="one" aspect={4 / 3}>
        <div />
      </ZoomLayer>
    </MediaStage>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('stage clip', () => {
  it('keeps one constant inset box around the zoom layer', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )

    const { container } = renderStage()
    const clip = container.querySelector('[data-stage-clip]')
    const layer = container.querySelector('[data-zoom-content]')?.parentElement ?? null

    expect(clip).not.toBeNull()
    expect(clip?.className).toContain('p-4')
    expect(clip?.querySelector('[data-stage-bleed]')).toBeNull()
    expect(layer?.className).toContain('relative')
    expect(layer?.className).not.toContain('absolute')
    expect(clip?.contains(layer)).toBe(true)
  })
})
