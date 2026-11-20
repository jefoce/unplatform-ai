import { isNil } from 'lodash-es'

import { type MaskSize, paintInto, type PaintParams } from './mask-paint'
import { overlayMask, resizeMask, TINT } from './mask-raster'

interface SetMaskParams extends MaskSize {
  mask: Uint8Array
}

export interface Renderer {
  loadImage: (src: string) => void
  setMask: (params: SetMaskParams) => void
  paint: (params: PaintParams) => void
  resize: (params: MaskSize) => void
  dispose: () => void
}

function createLocalRenderer(canvas: HTMLCanvasElement, size: MaskSize): Renderer {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  let image: HTMLImageElement | null = null
  let fullMask: Uint8Array | null = null
  let fullSize: MaskSize = { width: 1, height: 1 }
  let displayMask: Uint8Array = new Uint8Array(canvas.width * canvas.height).fill(255)

  const draw = () => {
    if (isNil(context)) {
      return
    }

    context.clearRect(0, 0, canvas.width, canvas.height)

    if (!isNil(image)) {
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
    }

    overlayMask({ context, displayMask, width: canvas.width, height: canvas.height })
  }

  const resize = (next: MaskSize) => {
    canvas.width = next.width
    canvas.height = next.height

    displayMask = resizeMask({
      ...next,
      mask: fullMask,
      sourceWidth: fullSize.width,
      sourceHeight: fullSize.height,
    })

    draw()
  }

  canvas.width = size.width
  canvas.height = size.height

  return {
    loadImage: (src) => {
      image = new Image()
      image.onload = draw
      image.src = src
    },
    setMask: (params) => {
      fullMask = params.mask
      fullSize = { width: params.width, height: params.height }

      displayMask = resizeMask({
        width: canvas.width,
        height: canvas.height,
        mask: fullMask,
        sourceWidth: fullSize.width,
        sourceHeight: fullSize.height,
      })

      draw()
    },
    paint: (params) => {
      paintInto({ ...params, target: displayMask, width: canvas.width, height: canvas.height })
      draw()
    },
    resize,
    dispose: () => {
      image = null
    },
  }
}

function createWorkerRenderer(canvas: HTMLCanvasElement, size: MaskSize): Renderer | null {
  if (typeof Worker === 'undefined' || !('transferControlToOffscreen' in canvas)) {
    return null
  }

  try {
    const worker = new Worker('/mask-worker.js')
    const offscreen = canvas.transferControlToOffscreen()

    worker.postMessage(
      {
        type: 'init',
        canvas: offscreen,
        width: size.width,
        height: size.height,
        fullWidth: size.width,
        fullHeight: size.height,
        tint: TINT,
      },
      [offscreen],
    )

    return {
      loadImage: (src) => {
        const image = new Image()

        image.onload = () => {
          void createImageBitmap(image).then((bitmap) => {
            worker.postMessage({ type: 'image', bitmap }, [bitmap])
          })
        }

        image.src = src
      },
      setMask: (params) => {
        worker.postMessage({
          type: 'mask',
          mask: params.mask,
          width: params.width,
          height: params.height,
        })
      },
      paint: (params) => {
        worker.postMessage({ type: 'paint', ...params })
      },
      resize: (params) => {
        worker.postMessage({ type: 'resize', ...params })
      },
      dispose: () => {
        worker.terminate()
      },
    }
  } catch {
    return null
  }
}

/**
 * Worker renderer when OffscreenCanvas exists, main-thread renderer otherwise.
 */
export function createRenderer(canvas: HTMLCanvasElement, size: MaskSize): Renderer {
  const worker = createWorkerRenderer(canvas, size)

  if (!isNil(worker)) {
    canvas.dataset.maskRenderer = 'worker'

    return worker
  }

  canvas.dataset.maskRenderer = 'fallback'

  return createLocalRenderer(canvas, size)
}
