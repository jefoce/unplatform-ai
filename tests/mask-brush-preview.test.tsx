// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MaskBrushPreview } from '@/features/tools/mask/mask-brush-preview'
import { createLiveStroke } from '@/features/tools/mask/mask-display-stroke'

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

describe('mask brush preview', () => {
  it('skips the scale until the image size is known', () => {
    render(<MaskBrushPreview radius={10} hardness={1} displayScale={Number.POSITIVE_INFINITY} />)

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
