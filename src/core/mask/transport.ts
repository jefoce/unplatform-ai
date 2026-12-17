import { isNil } from 'lodash-es'

export const MASK_TRANSPORTS = ['native-areas', 'native-union', 'api', 'guide'] as const

export type MaskTransport = (typeof MASK_TRANSPORTS)[number]

export interface MaskTransportParams {
  maskMax?: number
  maskPrompts?: boolean
  apiTransport?: MaskTransport
  areaCount: number
  hasMasksV2Feature?: boolean
}

/**
 * Native masks win when the model declares them.
 * A per-area mask needs the v2 feature and one mask per area.
 */
export function maskTransportFor(params: MaskTransportParams): MaskTransport {
  const {
    maskMax,
    maskPrompts: hasMaskPrompts,
    apiTransport,
    areaCount,
    hasMasksV2Feature,
  } = params

  if (apiTransport === 'guide') {
    return 'guide'
  }

  if (!isNil(apiTransport)) {
    return apiTransport
  }

  if (isNil(maskMax) || maskMax < 1) {
    return 'guide'
  }

  if (hasMaskPrompts === true && hasMasksV2Feature === true && maskMax >= areaCount) {
    return 'native-areas'
  }

  return 'native-union'
}
