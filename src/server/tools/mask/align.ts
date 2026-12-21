import 'server-only'

import type { ModelAlignment } from './align-config'
import { estimateModelAlignment, type ModelAlignParams } from './align-estimate'
import { warpModelAlignment } from './align-warp'
import type { RgbaPixels } from './pixels'

export interface AlignedModel {
  pixels: RgbaPixels
  alignment: ModelAlignment
  isWarped: boolean
}

export function alignModelToSource(params: ModelAlignParams): AlignedModel {
  const alignment = estimateModelAlignment(params)
  const pixels = warpModelAlignment({ model: params.model, alignment })

  return { pixels, alignment, isWarped: pixels !== params.model }
}
