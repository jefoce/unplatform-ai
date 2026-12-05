// @vitest-environment jsdom
import { useRef } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { usePointerDrag, usePointerDropTarget } from '@/ui/use-pointer-drag'

interface HarnessProps {
  onDrop: (payload: unknown, point: { x: number; y: number }) => void
}

function Harness(props: HarnessProps) {
  const targetRef = useRef<HTMLDivElement>(null)

  usePointerDropTarget({
    ref: targetRef,
    accepts: (payload) => {
      return payload === 'payload'
    },
    onDrop: props.onDrop,
  })

  const drag = usePointerDrag({ payload: 'payload' })

  return (
    <div>
      <div data-testid="source" onPointerDown={drag.onPointerDown} />
      <div ref={targetRef} data-testid="target" />
    </div>
  )
}

function pressAt(element: Element, pointerId: number, x: number, y: number): void {
  fireEvent.pointerDown(element, { button: 0, pointerId, clientX: x, clientY: y })
}

function moveTo(pointerId: number, x: number, y: number): void {
  fireEvent.pointerMove(window, { pointerId, clientX: x, clientY: y })
}

function releaseAt(pointerId: number, x: number, y: number): void {
  fireEvent.pointerUp(window, { pointerId, clientX: x, clientY: y })
}

afterEach(() => {
  cleanup()
  document.querySelector('[data-pointer-drag-ghost]')?.remove()
})

describe('usePointerDrag', () => {
  it('waits for 4 px before the ghost appears', () => {
    render(<Harness onDrop={vi.fn()} />)
    const source = document.querySelector('[data-testid="source"]')

    if (source === null) {
      throw new Error('missing source')
    }

    pressAt(source, 1, 10, 10)
    moveTo(1, 12, 10)

    expect(document.querySelector('[data-pointer-drag-ghost]')).toBeNull()

    moveTo(1, 20, 10)

    expect(document.querySelector('[data-pointer-drag-ghost]')).not.toBeNull()

    releaseAt(1, 20, 10)
  })

  it('drops on a registered target under the pointer', () => {
    const onDrop = vi.fn()

    render(<Harness onDrop={onDrop} />)
    const source = document.querySelector('[data-testid="source"]')
    const target = document.querySelector('[data-testid="target"]')

    if (source === null || target === null) {
      throw new Error('missing drag nodes')
    }

    document.elementFromPoint = () => {
      return target
    }

    pressAt(source, 2, 0, 0)
    moveTo(2, 10, 10)
    releaseAt(2, 12, 14)

    expect(onDrop).toHaveBeenCalledWith('payload', { x: 12, y: 14 })
  })

  it('cancels the drag on Escape', () => {
    const onDrop = vi.fn()

    render(<Harness onDrop={onDrop} />)
    const source = document.querySelector('[data-testid="source"]')
    const target = document.querySelector('[data-testid="target"]')

    if (source === null || target === null) {
      throw new Error('missing drag nodes')
    }

    document.elementFromPoint = () => {
      return target
    }

    pressAt(source, 3, 0, 0)
    moveTo(3, 20, 20)
    fireEvent.keyDown(window, { key: 'Escape' })
    releaseAt(3, 20, 20)

    expect(onDrop).not.toHaveBeenCalled()
    expect(document.querySelector('[data-pointer-drag-ghost]')).toBeNull()
  })
})
