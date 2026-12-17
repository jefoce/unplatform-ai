import 'server-only'

interface LineParams {
  source: Uint8Array
  output: Uint8Array
  start: number
  step: number
  inner: number
  radius: number
  window: number
}

interface LineFillParams extends LineParams {
  forward: Uint8Array
  backward: Uint8Array
}

function fillForward(params: LineFillParams): void {
  const { source, start, step, inner, window, forward } = params
  let running = 0

  for (let index = 0; index < inner; index += 1) {
    const value = source[start + index * step] ?? 0

    running = Math.max(running, value)

    if (index % window === 0) {
      running = value
    }

    forward[index] = running
  }
}

function isBlockEnd(params: LineFillParams, index: number): boolean {
  return index === params.inner - 1 || (index + 1) % params.window === 0
}

function fillBackward(params: LineFillParams): void {
  const { source, start, step, inner, backward } = params
  let running = 0

  for (let index = inner - 1; index >= 0; index -= 1) {
    const value = source[start + index * step] ?? 0

    running = Math.max(running, value)

    if (isBlockEnd(params, index)) {
      running = value
    }

    backward[index] = running
  }
}

function emitWindow(params: LineFillParams): void {
  const { output, start, step, inner, radius, forward, backward } = params

  for (let index = 0; index < inner; index += 1) {
    const left = Math.max(0, index - radius)
    const right = Math.min(inner - 1, index + radius)

    output[start + index * step] = Math.max(backward[left] ?? 0, forward[right] ?? 0)
  }
}

/**
 * One line of a max filter, using forward and backward block maxima.
 */
function maxLine(params: LineParams): void {
  const fill = {
    ...params,
    forward: new Uint8Array(params.inner),
    backward: new Uint8Array(params.inner),
  }

  fillForward(fill)
  fillBackward(fill)
  emitWindow(fill)
}

interface SlidingMaxParams {
  source: Uint8Array
  width: number
  height: number
  radius: number
  isHorizontal: boolean
}

function slidingMax(params: SlidingMaxParams): Uint8Array {
  const { source, width, height, radius, isHorizontal } = params

  const output = new Uint8Array(source.length)
  const outer = isHorizontal ? height : width
  const inner = isHorizontal ? width : height
  const step = isHorizontal ? 1 : width
  const lineStep = isHorizontal ? width : 1

  for (let line = 0; line < outer; line += 1) {
    maxLine({
      source,
      output,
      start: line * lineStep,
      step,
      inner,
      radius,
      window: radius * 2 + 1,
    })
  }

  return output
}

export interface DilateMaskParams {
  mask: Uint8Array
  width: number
  height: number
  radius: number
}

/**
 * Square dilation, separable and linear in the radius.
 */
export function dilateMask(params: DilateMaskParams): Uint8Array {
  const { mask, width, height, radius } = params

  const horizontal = slidingMax({ source: mask, width, height, radius, isHorizontal: true })

  return slidingMax({ source: horizontal, width, height, radius, isHorizontal: false })
}
