import { type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { createRenderer, type Renderer } from './mask-renderer'

const CANVAS_SCALE = 2

interface UseMaskRendererParams {
  containerRef: RefObject<HTMLDivElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  src: string
  mask: Uint8Array | null
  width: number
  height: number
}

function displaySize(container: HTMLDivElement) {
  const rect = container.getBoundingClientRect()

  return {
    width: Math.max(1, Math.round(rect.width * CANVAS_SCALE)),
    height: Math.max(1, Math.round(rect.height * CANVAS_SCALE)),
  }
}

export function useMaskRenderer(params: UseMaskRendererParams): RefObject<Renderer | null> {
  const { containerRef, canvasRef, src, mask, width, height } = params
  const rendererRef = useRef<Renderer | null>(null)

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current

    if (isNil(container) || isNil(canvas) || width <= 0 || height <= 0) {
      return
    }

    const renderer = createRenderer(canvas, displaySize(container))

    const observer = new ResizeObserver(() => {
      renderer.resize(displaySize(container))
    })

    rendererRef.current = renderer
    observer.observe(container)
    renderer.loadImage(src)

    return () => {
      observer.disconnect()
      renderer.dispose()
      rendererRef.current = null
    }
  }, [canvasRef, containerRef, height, src, width])

  useEffect(() => {
    if (!isNil(mask)) {
      rendererRef.current?.setMask({ mask, width, height })
    }
  }, [height, mask, width])

  return rendererRef
}
