// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '../src/core/schemas/edit-stack'
import { useSettledHoverVersion } from '../src/features/history/list/use-settled-hover-version'
import { version } from './helpers/version-list-fixtures'

interface FakeImage {
  onload: (() => void) | null
  onerror: (() => void) | null
  src: string
}

const images: FakeImage[] = []

class TestImage implements FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  src = ''

  constructor() {
    images.push(this)
  }
}

function Harness(props: { target: EditVersion | null }) {
  const settled = useSettledHoverVersion({
    target: props.target,
    recordId: 'record-1',
    recordKind: 'image',
  })

  return <div data-testid="settled">{settled?.id ?? ''}</div>
}

function hovered(id: string): EditVersion {
  return version({ id, parentId: null, label: id })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', TestImage)
  images.length = 0
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('settled hover version', () => {
  it('shows only the last version after moving across four rows quickly', () => {
    const first = hovered('v1')
    const rest = [hovered('v2'), hovered('v3'), hovered('v4')]
    const view = render(<Harness target={first} />)

    for (const target of rest) {
      view.rerender(<Harness target={target} />)
      vi.advanceTimersByTime(20)
    }

    vi.advanceTimersByTime(80)

    expect(images).toHaveLength(1)

    act(() => {
      images[0]?.onload?.()
    })

    expect(view.getByTestId('settled').textContent).toBe('v4')
  })

  it('keeps the current version until the next image decodes', () => {
    const first = hovered('v1')
    const second = hovered('v2')
    const view = render(<Harness target={first} />)

    vi.advanceTimersByTime(80)

    act(() => {
      images[0]?.onload?.()
    })

    expect(view.getByTestId('settled').textContent).toBe('v1')

    view.rerender(<Harness target={second} />)
    vi.advanceTimersByTime(80)

    expect(view.getByTestId('settled').textContent).toBe('v1')

    act(() => {
      images[1]?.onload?.()
    })

    expect(view.getByTestId('settled').textContent).toBe('v2')
  })

  it('drops a load that went stale before it decoded', () => {
    const first = hovered('v1')
    const second = hovered('v2')
    const view = render(<Harness target={first} />)

    vi.advanceTimersByTime(80)
    view.rerender(<Harness target={second} />)
    vi.advanceTimersByTime(80)

    act(() => {
      images[0]?.onload?.()
    })

    expect(view.getByTestId('settled').textContent).toBe('')

    act(() => {
      images[1]?.onload?.()
    })

    expect(view.getByTestId('settled').textContent).toBe('v2')
  })
})
