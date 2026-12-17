// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MaskBrushCursor } from '@/features/tools/mask/mask-brush-cursor'
import { MaskBrushPreview } from '@/features/tools/mask/mask-brush-preview'
import { createLiveStroke } from '@/features/tools/mask/mask-display-stroke'
import type { Renderer } from '@/features/tools/mask/mask-renderer'
import { stageDisplayScale } from '@/features/tools/mask/mask-stage-box'

function fakeRenderer(): { renderer: Renderer } {
  const renderer = {
    paintMaskRegion: () => {},
  } as unknown as Renderer

  return { renderer }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('mask stage display scale', () => {
  it('stays null until both sizes are known and finite', () => {
    expect(stageDisplayScale({ imageWidth: 0, boxWidth: 400 })).toBeNull()
    expect(stageDisplayScale({ imageWidth: 800, boxWidth: 0 })).toBeNull()
    expect(stageDisplayScale({ imageWidth: Number.NaN, boxWidth: 400 })).toBeNull()
    expect(stageDisplayScale({ imageWidth: 800, boxWidth: Number.POSITIVE_INFINITY })).toBeNull()
    expect(stageDisplayScale({ imageWidth: 800, boxWidth: 400 })).toBe(0.5)
  })

  it('shows no cursor until the scale is valid and hides it again at zero width', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { rerender } = render(
      <MaskBrushCursor radius={10} displayScale={null} scale={1} isVisible />,
    )

    expect(document.querySelector('[data-mask-brush-cursor]')).toBeNull()

    rerender(<MaskBrushCursor radius={10} displayScale={0.5} scale={1} isVisible />)

    const cursor = document.querySelector<HTMLElement>('[data-mask-brush-cursor]')

    expect(cursor?.style.width).toBe('10px')

    rerender(<MaskBrushCursor radius={10} displayScale={null} scale={1} isVisible />)

    expect(document.querySelector('[data-mask-brush-cursor]')).toBeNull()
    expect(errors).not.toHaveBeenCalled()
  })
})

describe('mask brush cursor over area controls', () => {
  it('hides the ring while the pointer is over the area controls', () => {
    const stage = document.createElement('div')
    const controls = document.createElement('div')

    controls.setAttribute('data-mask-area-controls', '')
    stage.append(controls)
    document.body.append(stage)

    const stageRef = { current: stage }

    render(
      <MaskBrushCursor radius={10} displayScale={0.5} scale={1} stageRef={stageRef} isVisible />,
    )

    act(() => {
      stage.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 }),
      )
    })

    expect(document.querySelector('[data-mask-brush-cursor]')).not.toBeNull()

    act(() => {
      controls.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 }),
      )
    })

    expect(document.querySelector('[data-mask-brush-cursor]')).toBeNull()

    stage.remove()
  })
})

describe('mask brush preview', () => {
  it('skips the footprint until the scale is valid', () => {
    render(<MaskBrushPreview radius={10} hardness={1} displayScale={null} />)

    expect(document.querySelector('[data-brush-preview]')).toBeNull()
  })

  it('draws a finite footprint', () => {
    render(<MaskBrushPreview radius={10} hardness={1} displayScale={2} />)

    const preview = document.querySelector<HTMLElement>('[data-brush-preview]')

    expect(preview?.style.width).toBe('40px')
  })
})

describe('mask live eraser', () => {
  it('erases pixels live during the drag', () => {
    const { renderer } = fakeRenderer()
    const mask = new Uint8Array(100 * 100)

    mask.fill(255)

    const session = createLiveStroke({
      renderer,
      mask,
      width: 100,
      height: 100,
      radius: 10,
      hardness: 1,
      isErase: true,
    })

    expect(session).not.toBeNull()

    session?.dab({ x: 40, y: 50 })
    session?.extend({ x: 60, y: 50 })

    const preview = session?.previewMask() ?? new Uint8Array(0)

    expect(preview[50 * 100 + 45]).toBe(0)
  })
})
