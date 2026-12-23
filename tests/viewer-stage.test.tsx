// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ViewerStage } from '@/features/preview/ViewerStage'

afterEach(cleanup)

describe('ViewerStage', () => {
  it('keeps the shared stage frame and renders chrome slots around the body', () => {
    const { container } = render(
      <ViewerStage
        backdrop={{ kind: 'gradient', seed: 'viewer' }}
        toolbar={<span>Tool bar</span>}
        stageOverlay={<div>Stage overlay</div>}
        nav={{
          hasPrevious: true,
          hasNext: false,
          onPrevious: vi.fn(),
          onNext: vi.fn(),
        }}
      >
        <div>Viewer body</div>
      </ViewerStage>,
    )

    const stage = container.querySelector<HTMLElement>('[data-media-stage]')

    expect(stage?.className).toContain('rounded-control')
    expect(screen.getByText('Viewer body')).toBeDefined()
    expect(screen.getByText('Tool bar')).toBeDefined()
    expect(screen.getByText('Stage overlay')).toBeDefined()
    expect(container.querySelectorAll('[data-media-stage] button')).toHaveLength(2)
  })
})
