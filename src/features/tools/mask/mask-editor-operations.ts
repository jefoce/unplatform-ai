import {
  clearMask,
  featherMask,
  growMask,
  invertMask,
  shrinkMask,
} from '@/core/tools/mask/mask-ops'

export const MASK_GROW_STEP_PX = 2
export const MASK_FEATHER_STEP_PX = 4

export const MASK_OPERATIONS = ['invert', 'grow', 'shrink', 'feather', 'clear'] as const

export type MaskOperation = (typeof MASK_OPERATIONS)[number]

interface MaskOperationParams {
  mask: Uint8Array
  width: number
  height: number
  growPx: number
  featherPx: number
}

const OPERATIONS = {
  invert: (params: MaskOperationParams) => {
    return invertMask(params.mask)
  },
  grow: (params: MaskOperationParams) => {
    return growMask({
      mask: params.mask,
      width: params.width,
      height: params.height,
      px: params.growPx,
    })
  },
  shrink: (params: MaskOperationParams) => {
    return shrinkMask({
      mask: params.mask,
      width: params.width,
      height: params.height,
      px: params.growPx,
    })
  },
  feather: (params: MaskOperationParams) => {
    return featherMask({
      mask: params.mask,
      width: params.width,
      height: params.height,
      px: params.featherPx,
    })
  },
  clear: (params: MaskOperationParams) => {
    return clearMask(params.mask)
  },
} satisfies Record<MaskOperation, (params: MaskOperationParams) => Uint8Array>

export interface ApplyMaskOperationParams extends MaskOperationParams {
  operation: MaskOperation
}

export function applyMaskOperation(params: ApplyMaskOperationParams): Uint8Array {
  const { operation } = params

  return OPERATIONS[operation](params)
}
