// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PendingEffect } from '@/features/history/status/PendingEffect'

import { required } from './helpers/required'

let lastCallback: IntersectionObserverCallback | null = null

class TriggerObserver {
  constructor(callback: IntersectionObserverCallback) {
    lastCallback = callback
  }

  observe() {}

  unobserve() {}

  disconnect() {}
}

function emit(isIntersecting: boolean): void {
  act(() => {
    lastCallback?.([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver)
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  lastCallback = null
})

describe('pending effect', () => {
  it('renders the glow and ring running on screen', () => {
    vi.stubGlobal('IntersectionObserver', TriggerObserver)
    const { container } = render(<PendingEffect tone="accent" />)

    const glow = required(
      container.querySelector<HTMLElement>('[data-tone="accent"] .pending-glow'),
      'glow',
    )

    const ring = required(
      container.querySelector<HTMLElement>('[data-tone="accent"] .pending-ring'),
      'ring',
    )

    expect(glow.style.animationPlayState).toBe('running')
    expect(ring.style.animationPlayState).toBe('running')
  })

  it('pauses both layers off screen', () => {
    vi.stubGlobal('IntersectionObserver', TriggerObserver)
    const { container } = render(<PendingEffect tone="accent" />)

    const glow = required(
      container.querySelector<HTMLElement>('[data-tone="accent"] .pending-glow'),
      'glow',
    )

    const ring = required(
      container.querySelector<HTMLElement>('[data-tone="accent"] .pending-ring'),
      'ring',
    )

    emit(false)

    expect(glow.style.animationPlayState).toBe('paused')
    expect(ring.style.animationPlayState).toBe('paused')

    emit(true)

    expect(glow.style.animationPlayState).toBe('running')
  })

  it('renders the failed tone without a ring', () => {
    vi.stubGlobal('IntersectionObserver', TriggerObserver)
    const { container } = render(<PendingEffect tone="red" />)

    expect(container.querySelector('[data-tone="red"] .pending-glow')).not.toBeNull()
    expect(container.querySelector('[data-tone="red"] .pending-ring')).toBeNull()
  })
})
