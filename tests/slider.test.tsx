// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Slider } from '@/ui/Slider'

class ResizeObserverStub {
  observe() {}

  unobserve() {}

  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub)

afterEach(() => {
  cleanup()
})

describe('slider', () => {
  it('paints the glass tone on the track, range and thumb', () => {
    const { container } = render(
      <Slider value={2} min={1} max={4} tone="glass" ariaLabel="Glass" onValueChange={vi.fn()} />,
    )

    const thumb = container.querySelector('[role="slider"]')

    const track = [...container.querySelectorAll('span')].find((node) => {
      return node.className.includes('bg-fg/20')
    })

    const range = [...container.querySelectorAll('span')].find((node) => {
      return node.className.includes('bg-fg/70')
    })

    expect(thumb?.className).toContain('bg-fg')
    expect(thumb?.className).not.toContain('bg-white')
    expect(track).toBeDefined()
    expect(range).toBeDefined()
  })
})
