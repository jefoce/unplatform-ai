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
  tint: readonly [number, number, number, number]
}

export function useMaskRenderer(params: UseMaskRendererParams): RefObject<Renderer | null> {
  const { canvasRef, mask, width, height, redrawKey, viewScale, tint } = params
  const rendererRef = useRef<Renderer | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current

    if (isNil(canvas) || width <= 0 || height <= 0) {
      return
    }

    const renderer = createRenderer(canvas, { size: { width, height }, tint })

    renderer.resize({ width, height })
    rendererRef.current = renderer

    return () => {
      releaseRenderer(canvas)
      rendererRef.current = null
    }
  }, [canvasRef, height, tint, width])

  useEffect(() => {
    if (!isNil(mask)) {
      rendererRef.current?.setMask({ mask, width, height })
    }
  }, [height, mask, redrawKey, width])

  useEffect(() => {
    rendererRef.current?.setTint(tint)
  }, [tint])

  useEffect(() => {
    rendererRef.current?.setViewScale(viewScale)
  }, [viewScale])

  return rendererRef
}
