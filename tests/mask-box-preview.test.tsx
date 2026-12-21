// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolBox } from '@/core/tools/tool-inputs'
import { MaskCanvas } from '@/features/tools/mask/MaskCanvas'

vi.mock('@/features/tools/mask/use-mask-renderer', () => {
  return {
    useMaskRenderer: () => {
      return { current: null }
    },
  }
})

const NOOP = () => {}

const SEGMENT_TOOL = { tool: 'segment', isSegmentAllowed: true } as const

interface HarnessProps {
  boxPreview: ToolBox | null
}

function Harness(props: HarnessProps) {
  const [box, setBox] = useState<ToolBox | null>(props.boxPreview)

  return (
    <MaskCanvas
      width={1360}
      height={768}
      isReady
      mask={null}
      radius={16}
      hardness={0.85}
      tool="segment"
      isSegmentAllowed
      isPanMode={false}
      redrawKey={0}
      onStrokeMask={NOOP}
      boxPreview={box}
      onSegmentPoint={NOOP}
      onSegmentBox={NOOP}
      onBoxPreview={setBox}
    />
  )
}

function canvas(boxPreview: null | ToolBox) {
  return <Harness boxPreview={boxPreview} />
}

beforeEach(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => {
      return { left: 0, top: 0, width: 1360, height: 768, right: 1360, bottom: 768 }
    },
  })

  Object.defineProperty(Element.prototype, 'setPointerCapture', {
    configurable: true,
    value: () => {},
  })

  Object.defineProperty(Element.prototype, 'releasePointerCapture', {
    configurable: true,
    value: () => {},
  })

  Object.defineProperty(Element.prototype, 'hasPointerCapture', {
    configurable: true,
    value: () => {
      return false
    },
  })
})

afterEach(() => {
  cleanup()
})

describe('mask segment box feedback', () => {
  it('draws the rectangle only while the box preview is set', () => {
    const { container, rerender } = render(
      <MaskCanvas
        width={1360}
        height={768}
        isReady
        mask={null}
        radius={16}
        hardness={0.85}
        {...SEGMENT_TOOL}
        isPanMode={false}
        redrawKey={0}
        onStrokeMask={NOOP}
        boxPreview={null}
        onSegmentPoint={NOOP}
        onSegmentBox={NOOP}
        onBoxPreview={NOOP}
      />,
    )

    expect(container.querySelector('[data-mask-box-preview]')).toBeNull()

    rerender(
      <MaskCanvas
        width={1360}
        height={768}
        isReady
        mask={null}
        radius={16}
        hardness={0.85}
        {...SEGMENT_TOOL}
        isPanMode={false}
        redrawKey={0}
        onStrokeMask={NOOP}
        boxPreview={{ x1: 10, y1: 20, x2: 210, y2: 120 }}
        onSegmentPoint={NOOP}
        onSegmentBox={NOOP}
        onBoxPreview={NOOP}
      />,
    )

    const rect = container.querySelector('[data-mask-box-preview] rect')

    expect(rect).not.toBeNull()
    expect(rect?.getAttribute('width')).toBe('200')
    expect(rect?.getAttribute('height')).toBe('100')
    expect(rect?.getAttribute('vector-effect')).toBe('non-scaling-stroke')
    expect(rect?.getAttribute('stroke-width')).toBe('1')
    expect(rect?.getAttribute('fill-opacity')).toBe('0.06')

    rerender(
      <MaskCanvas
        width={1360}
        height={768}
        isReady
        mask={null}
        radius={16}
        hardness={0.85}
        {...SEGMENT_TOOL}
        isPanMode={false}
        redrawKey={0}
        onStrokeMask={NOOP}
        boxPreview={null}
        onSegmentPoint={NOOP}
        onSegmentBox={NOOP}
        onBoxPreview={NOOP}
      />,
    )

    expect(container.querySelector('[data-mask-box-preview]')).toBeNull()
  })
})

describe('mask canvas ready state', () => {
  it('keeps the rectangle between pointer down and pointer up', () => {
    const { container } = render(canvas(null))
    const live = container.querySelector('[aria-label="Mask canvas input"]')

    expect(live).not.toBeNull()

    if (live === null) {
      return
    }

    fireEvent.pointerDown(live, { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
    expect(container.querySelector('[data-mask-box-preview]')).toBeNull()

    fireEvent.pointerMove(live, { pointerId: 1, clientX: 210, clientY: 110 })
    expect(container.querySelector('[data-mask-box-preview]')).not.toBeNull()

    fireEvent.pointerUp(live, { pointerId: 1, clientX: 210, clientY: 110 })
    expect(container.querySelector('[data-mask-box-preview]')).toBeNull()
  })

  it('ignores pointer down before the editor areas are ready', () => {
    const { container } = render(
      <MaskCanvas
        width={1360}
        height={768}
        isReady={false}
        mask={null}
        radius={16}
        hardness={0.85}
        {...SEGMENT_TOOL}
        isPanMode={false}
        redrawKey={0}
        onStrokeMask={NOOP}
        boxPreview={null}
        onSegmentPoint={NOOP}
        onSegmentBox={NOOP}
        onBoxPreview={NOOP}
      />,
    )

    const live = container.querySelector('[aria-label="Mask canvas input"]')

    expect(live).not.toBeNull()

    if (live === null) {
      return
    }

    fireEvent.pointerDown(live, { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(live, { pointerId: 1, clientX: 210, clientY: 110 })
    expect(container.querySelector('[data-mask-box-preview]')).toBeNull()
  })
})
