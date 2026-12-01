// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MaskBrushPreview } from '@/features/tools/mask/mask-brush-preview'
import { MaskDisplayScaleContext } from '@/features/tools/mask/mask-display-scale'
import { createLiveStroke } from '@/features/tools/mask/mask-display-stroke'
import { stageDisplayScale } from '@/features/tools/mask/mask-stage-box'
import { MaskStageBrush } from '@/features/tools/mask/mask-stage-brush'

interface DrawCall {
  operation: string
}

interface FakeContext {
  globalCompositeOperation: string
  globalAlpha: number
  clearRect: () => void
  createImageData: (width: number, height: number) => ImageData
  putImageData: () => void
  drawImage: () => void
}

function fakeContext(calls: DrawCall[]): FakeContext {
  const context: FakeContext = {
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    clearRect: () => {},
    createImageData: (width, height) => {
      return { data: new Uint8ClampedArray(width * height * 4) } as ImageData
    },
    putImageData: () => {},
    drawImage: () => {
      calls.push({ operation: context.globalCompositeOperation })
    },
  }

  return context
}

function installCanvas(): DrawCall[] {
  const calls: DrawCall[] = []

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    return fakeContext(calls) as unknown as CanvasRenderingContext2D
  })

  return calls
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
      <MaskDisplayScaleContext.Provider value={null}>
        <MaskStageBrush radius={10} hardness={1} isBrushCursor />
      </MaskDisplayScaleContext.Provider>,
    )

    expect(document.querySelector('[data-mask-brush-cursor]')).toBeNull()
    expect(document.querySelector('[data-brush-preview]')).toBeNull()

    rerender(
      <MaskDisplayScaleContext.Provider value={0.5}>
        <MaskStageBrush radius={10} hardness={1} isBrushCursor />
      </MaskDisplayScaleContext.Provider>,
    )

    const cursor = document.querySelector<HTMLElement>('[data-mask-brush-cursor]')

    expect(cursor?.style.width).toBe('10px')

    rerender(
      <MaskDisplayScaleContext.Provider value={null}>
        <MaskStageBrush radius={10} hardness={1} isBrushCursor />
      </MaskDisplayScaleContext.Provider>,
    )

    expect(document.querySelector('[data-mask-brush-cursor]')).toBeNull()
    expect(errors).not.toHaveBeenCalled()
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
    const calls = installCanvas()
    const canvas = document.createElement('canvas')

    canvas.width = 100
    canvas.height = 100

    const session = createLiveStroke({
      canvas,
      width: 100,
      height: 100,
      radius: 10,
      hardness: 1,
      isErase: true,
      zoomScale: 1,
    })

    expect(session).not.toBeNull()

    session?.dab({ x: 40, y: 50 })
    session?.extend({ x: 60, y: 50 })

    expect(
      calls.some((call) => {
        return call.operation === 'destination-out'
      }),
    ).toBe(true)
  })
})
