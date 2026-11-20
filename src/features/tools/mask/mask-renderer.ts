import { isNil } from 'lodash-es'

import { type MaskSize, paintInto, type PaintParams } from './mask-paint'
import { overlayMask, resizeMask, TINT } from './mask-raster'

interface SetMaskParams extends MaskSize {
  mask: Uint8Array
}

export interface Renderer {
  setMask: (params: SetMaskParams) => void
  paint: (params: PaintParams) => void
  resize: (params: MaskSize) => void
  dispose: () => void
}

const RENDERERS = new WeakMap<HTMLCanvasElement, Renderer>()
const TRANSFERRED = new WeakSet<HTMLCanvasElement>()

type TimerId = ReturnType<typeof setTimeout>

const PENDING_DISPOSE = new WeakMap<HTMLCanvasElement, TimerId>()

function createNoopRenderer(): Renderer {
  return {
    setMask: () => {},
    paint: () => {},
    resize: () => {},
    dispose: () => {},
  }
}

function createLocalRenderer(canvas: HTMLCanvasElement, size: MaskSize): Renderer {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  let fullMask: Uint8Array | null = null
  let fullSize: MaskSize = { width: 1, height: 1 }
  let displayMask: Uint8Array = new Uint8Array(canvas.width * canvas.height)

  const draw = () => {
    if (isNil(context)) {
      return
    }

    context.clearRect(0, 0, canvas.width, canvas.height)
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
    dispose: () => {},
  }
}

/**
 * Returns null when the canvas is still available for a local 2d context.
 * Once the control is transferred there is no fallback, only a no-op renderer.
 */
function createWorkerRenderer(canvas: HTMLCanvasElement, size: MaskSize): Renderer | null {
  if (typeof Worker === 'undefined' || !('transferControlToOffscreen' in canvas)) {
    return null
  }

  let worker: Worker

  try {
    worker = new Worker('/mask-worker.js')
  } catch {
    return null
  }

  let offscreen: OffscreenCanvas

  try {
    offscreen = canvas.transferControlToOffscreen()
  } catch {
    worker.terminate()

    return null
  }

  TRANSFERRED.add(canvas)

  const renderer: Renderer = {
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

  try {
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
  } catch {
    worker.terminate()

    return createNoopRenderer()
  }

  return renderer
}

/**
 * One renderer per canvas element. A second call for the same canvas reuses it
 * instead of asking a transferred canvas for a 2d context.
 */
export function createRenderer(canvas: HTMLCanvasElement, size: MaskSize): Renderer {
  const pending = PENDING_DISPOSE.get(canvas)

  if (!isNil(pending)) {
    clearTimeout(pending)
    PENDING_DISPOSE.delete(canvas)
  }

  const existing = RENDERERS.get(canvas)

  if (!isNil(existing)) {
    return existing
  }

  if (TRANSFERRED.has(canvas)) {
    const noop = createNoopRenderer()

    RENDERERS.set(canvas, noop)

    return noop
  }

  const worker = createWorkerRenderer(canvas, size)
  const renderer = worker ?? createLocalRenderer(canvas, size)

  RENDERERS.set(canvas, renderer)

  const isTransferred = TRANSFERRED.has(canvas)
  const mode = isTransferred ? 'worker' : 'fallback'

  canvas.dataset.maskRenderer = mode

  return renderer
}

/**
 * Disposes after the current task, so a StrictMode remount reuses the renderer.
 */
export function releaseRenderer(canvas: HTMLCanvasElement): void {
  const pending = PENDING_DISPOSE.get(canvas)

  if (!isNil(pending)) {
    clearTimeout(pending)
  }

  const timer: TimerId = setTimeout(() => {
    PENDING_DISPOSE.delete(canvas)
    const renderer = RENDERERS.get(canvas)

    if (isNil(renderer)) {
      return
    }

    renderer.dispose()
    RENDERERS.delete(canvas)
  }, 0)

  PENDING_DISPOSE.set(canvas, timer)
}
