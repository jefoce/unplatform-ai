import { type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { createRenderer, releaseRenderer, type Renderer } from './mask-renderer'

interface UseMaskRendererParams {
  canvasRef: RefObject<HTMLCanvasElement | null>
  mask: Uint8Array | null
  width: number
  height: number
  redrawKey: number
  viewScale: number
}

export function useMaskRenderer(params: UseMaskRendererParams): RefObject<Renderer | null> {
  const { canvasRef, mask, width, height, redrawKey, viewScale } = params
  const rendererRef = useRef<Renderer | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current

    if (isNil(canvas) || width <= 0 || height <= 0) {
      return
    }

    const renderer = createRenderer(canvas, { width, height })

    renderer.resize({ width, height })
    rendererRef.current = renderer

    return () => {
      releaseRenderer(canvas)
      rendererRef.current = null
    }
  }, [canvasRef, height, width])

  useEffect(() => {
    if (!isNil(mask)) {
      rendererRef.current?.setMask({ mask, width, height })
    }
  }, [height, mask, redrawKey, width])

  useEffect(() => {
    rendererRef.current?.setViewScale(viewScale)
  }, [viewScale])

  return rendererRef
}
