import 'server-only'

import type { ChannelFit } from './colour-fit-core'
import type { RgbaPixels } from './pixels'

export interface ApplyFitsParams {
  model: RgbaPixels
  fits: readonly ChannelFit[]
}

function clampChannel(value: number): number {
  if (value < 0) {
    return 0
  }

  if (value > 255) {
    return 255
  }

  return Math.round(value)
}

function clampCount(value: number): number {
  if (value < 0 || value > 255) {
    return 1
  }

  return 0
}

/**
 * Applies a fit to every pixel of the model output, counting the values that
 * needed a clamp.
 */
export function applyFits(params: ApplyFitsParams): number {
  const { model, fits } = params
  const data = model.data
  const first = fits[0] ?? { gain: 1, bias: 0 }
  const second = fits[1] ?? { gain: 1, bias: 0 }
  const third = fits[2] ?? { gain: 1, bias: 0 }
  let clamped = 0

  for (let index = 0; index < data.length; index += 4) {
    const r = (data[index] ?? 0) * first.gain + first.bias
    const g = (data[index + 1] ?? 0) * second.gain + second.bias
    const b = (data[index + 2] ?? 0) * third.gain + third.bias

    clamped += clampCount(r) + clampCount(g) + clampCount(b)
    data[index] = clampChannel(r)
    data[index + 1] = clampChannel(g)
    data[index + 2] = clampChannel(b)
  }

  return clamped
}

export function previewModel(model: RgbaPixels, fits: readonly ChannelFit[]): RgbaPixels {
  const preview = { ...model, data: Buffer.from(model.data) }

  applyFits({ model: preview, fits })

  return preview
}
