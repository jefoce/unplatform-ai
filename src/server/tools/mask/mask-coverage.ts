import 'server-only'

import type { RgbaPixels } from './pixels'

interface CoverageParams {
  model: RgbaPixels
  isFullFrame: boolean
}

interface ClipParams {
  region: Uint8Array
  covered: Uint8Array
}

/**
 * Pixels the model can change. A placed box covers only its own box, so the
 * layer alpha marks the growth limit.
 */
export function coveragePlane(params: CoverageParams): Uint8Array {
  const { model, isFullFrame } = params
  const covered = new Uint8Array(model.width * model.height)

  if (isFullFrame) {
    covered.fill(1)

    return covered
  }

  for (const index of covered.keys()) {
    if ((model.data[index * 4 + 3] ?? 0) > 0) {
      covered[index] = 1
    }
  }

  return covered
}

export function clipToCoverage(params: ClipParams): void {
  const { region, covered } = params

  for (const index of region.keys()) {
    if ((covered[index] ?? 0) === 0) {
      region[index] = 0
    }
  }
}
