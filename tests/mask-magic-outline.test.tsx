// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MaskMagicOutline } from '@/features/tools/mask/mask-magic-outline'

function blockMask(): Uint8Array {
  const mask = new Uint8Array(16 * 16)

  for (let y = 5; y < 11; y += 1) {
    for (let x = 5; x < 11; x += 1) {
      mask[y * 16 + x] = 255
    }
  }

  return mask
}

function mockReducedMotion(isMatches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => {
      return { matches: isMatches }
    }),
  )
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('mask magic outline', () => {
  it('draws one path and removes itself after the animation', () => {
    mockReducedMotion(false)
    const onDone = vi.fn()

    const { container } = render(
      <MaskMagicOutline mask={blockMask()} width={16} height={16} onDone={onDone} />,
    )

    expect(container.querySelector('[data-mask-magic]')).not.toBeNull()
    expect(container.querySelectorAll('[data-mask-magic-path]').length).toBeGreaterThan(0)

    act(() => {
      vi.advanceTimersByTime(1299)
    })

    expect(onDone).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })

    expect(onDone).toHaveBeenCalledOnce()
  })

  it('holds a static outline for reduced motion then removes it', () => {
    mockReducedMotion(true)
    const onDone = vi.fn()

    const { container } = render(
      <MaskMagicOutline mask={blockMask()} width={16} height={16} onDone={onDone} />,
    )

    const svg = container.querySelector<SVGElement>('[data-mask-magic]')

    expect(svg).not.toBeNull()
    expect(svg?.style.opacity).toBe('0.6')

    act(() => {
      vi.advanceTimersByTime(599)
    })

    expect(onDone).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })

    expect(onDone).toHaveBeenCalledOnce()
  })
})
