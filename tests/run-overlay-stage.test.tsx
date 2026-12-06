// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { STATUS_HELP } from '@/core/status-help'
import type { StatusView } from '@/features/history/status/status-view'
import { StatusOverlay } from '@/features/history/status/StatusOverlay'
import { MediaStage } from '@/ui/MediaStage'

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

function runView(): StatusView {
  return {
    label: 'Smooth motion',
    tone: 'accent',
    help: STATUS_HELP.generating,
    error: null,
    progressPercent: 61,
    progressPhase: 'running',
  }
}

describe('run overlay', () => {
  it('paints the overlay against the stage container, not the padded clip', () => {
    const { container } = render(
      <MediaStage backdrop={{ kind: 'gradient', seed: 'overlay' }} stageOverlay={<div />}>
        <span />
      </MediaStage>,
    )

    const stage = container.querySelector('[data-media-stage]')
    const clip = container.querySelector('[data-stage-clip]')
    const overlay = container.querySelector<HTMLElement>('[data-stage-overlay]')

    expect(overlay).not.toBeNull()
    expect(overlay?.parentElement).toBe(stage)
    expect(clip?.contains(overlay)).toBe(false)
    expect(overlay?.style.borderRadius).toBe('inherit')
    expect(overlay?.className).toContain('overflow-hidden')
    // The overlay is outside the padded clip, so it owns the container the pill gap queries.
    expect(overlay?.className).toContain('@container')
  })

  it('keeps no accent edge bar on a stage fill overlay', () => {
    const { container } = render(<StatusOverlay view={runView()} fill hasEdgeProgress={false} />)

    expect(container.querySelector('[data-status-progress]')).toBeNull()
  })

  it('keeps the accent edge bar by default', () => {
    const { container } = render(<StatusOverlay view={runView()} fill />)

    expect(container.querySelector('[data-status-progress]')).not.toBeNull()
  })
})
