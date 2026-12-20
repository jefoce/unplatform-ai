// @vitest-environment jsdom
import { type ComponentProps, createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { STATUS_HELP } from '@/core/status-help'
import { ActiveRunPill } from '@/features/history/status/ActiveRunPill'
import type * as PendingEffectModule from '@/features/history/status/PendingEffect'
import type { StatusView } from '@/features/history/status/status-view'
import { StatusOverlay } from '@/features/history/status/StatusOverlay'
import type * as SpinnerModule from '@/ui/Spinner'

const renderCounts = vi.hoisted(() => {
  return { pending: 0, spinner: 0 }
})

vi.mock('@/features/history/status/PendingEffect', async (importOriginal) => {
  const actual = await importOriginal<typeof PendingEffectModule>()
  const Actual = actual.PendingEffect

  function countedPendingEffect(props: ComponentProps<typeof Actual>) {
    renderCounts.pending += 1

    return createElement(Actual, props)
  }

  return { ...actual, PendingEffect: countedPendingEffect }
})

vi.mock('@/ui/Spinner', async (importOriginal) => {
  const actual = await importOriginal<typeof SpinnerModule>()
  const Actual = actual.Spinner

  function countedSpinner(props: ComponentProps<typeof Actual>) {
    renderCounts.spinner += 1

    return createElement(Actual, props)
  }

  return { ...actual, Spinner: countedSpinner }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const START_MS = Date.parse('2026-12-20T00:00:00.000Z')
const GRACE_MS = 4000

function statusView(notBefore?: string, onCancel?: () => void): StatusView {
  return {
    label: 'Generating',
    tone: 'accent',
    help: STATUS_HELP.generating,
    error: null,
    graceNotBefore: notBefore,
    onCancel,
    progressPhase: 'waiting',
    isLive: true,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START_MS)
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  renderCounts.pending = 0
  renderCounts.spinner = 0
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('status clock isolation', () => {
  it('ticks the grace countdown without re-rendering the card, pending effect or spinner', () => {
    const onCancel = vi.fn()
    const notBefore = new Date(START_MS + GRACE_MS).toISOString()
    const { container } = render(<StatusOverlay view={statusView(notBefore, onCancel)} />)
    const pendingNode = container.querySelector('[data-pending-effect]')
    const pillNode = container.querySelector('[data-status-pill]')
    const spinnerNode = container.querySelector('[data-status-pill] [role="status"]')
    const cancel = screen.getByRole('button', { name: 'Cancel sending, 4 seconds left' })

    expect(pendingNode).not.toBeNull()
    expect(pillNode).not.toBeNull()
    expect(spinnerNode).not.toBeNull()
    expect(renderCounts.pending).toBe(1)
    expect(renderCounts.spinner).toBe(1)

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByRole('button', { name: 'Cancel sending, 3 seconds left' })).toBe(cancel)
    expect(renderCounts.pending).toBe(1)
    expect(renderCounts.spinner).toBe(1)
    expect(container.querySelector('[data-pending-effect]')).toBe(pendingNode)
    expect(container.querySelector('[data-status-pill]')).toBe(pillNode)
    expect(container.querySelector('[data-status-pill] [role="status"]')).toBe(spinnerNode)

    fireEvent.click(cancel)
    expect(onCancel).toHaveBeenCalledTimes(1)

    act(() => {
      vi.advanceTimersByTime(2000)
    })

    expect(screen.getByRole('button', { name: 'Cancel sending, 1 seconds left' })).toBe(cancel)

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.queryByRole('button', { name: /Cancel sending/ })).toBeNull()
    expect(container.querySelector('[data-status-pill]')).toBe(pillNode)
  })

  it('does not subscribe a live card without grace to the clock', () => {
    const { container } = render(<StatusOverlay view={statusView()} />)
    const pendingNode = container.querySelector('[data-pending-effect]')
    const spinnerNode = container.querySelector('[data-status-pill] [role="status"]')

    expect(renderCounts.pending).toBe(1)
    expect(renderCounts.spinner).toBe(1)

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(renderCounts.pending).toBe(1)
    expect(renderCounts.spinner).toBe(1)
    expect(container.querySelector('[data-pending-effect]')).toBe(pendingNode)
    expect(container.querySelector('[data-status-pill] [role="status"]')).toBe(spinnerNode)
  })

  it('ticks the active run pill countdown without re-rendering its spinner', () => {
    const onCancel = vi.fn()
    const notBefore = new Date(START_MS + GRACE_MS).toISOString()

    const { container } = render(
      <ActiveRunPill
        view={statusView()}
        isLabelVisible
        isGraceCancel
        graceNotBefore={notBefore}
        onCancel={onCancel}
      />,
    )

    const spinnerNode = container.querySelector('[data-status-pill] [role="status"]')
    const cancel = screen.getByRole('button', { name: 'Cancel sending, 4 seconds left' })

    expect(renderCounts.spinner).toBe(1)

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByRole('button', { name: 'Cancel sending, 3 seconds left' })).toBe(cancel)
    expect(renderCounts.spinner).toBe(1)
    expect(container.querySelector('[data-status-pill] [role="status"]')).toBe(spinnerNode)
  })
})
