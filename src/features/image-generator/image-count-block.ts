import { isNil } from 'lodash-es'

import { maskTransportFor } from '@/core/mask/transport'
import type { ImagePreset } from '@/core/presets/image/types'

import { imageReferenceMax } from './preset'

interface ImageCountBlockParams {
  preset: ImagePreset
  refCount: number
  areaCount: number
}

/**
 * Images the transport needs, source plus guide plus refs for guide models.
 */
function transportNeed(params: ImageCountBlockParams): number {
  const { preset, refCount, areaCount } = params

  const transport = maskTransportFor({
    maskMax: preset.maskMax,
    maskPrompts: preset.params.includes('input_references'),
    apiTransport: preset.maskTransport,
    areaCount,
    hasMasksV2Feature: !isNil(preset.maskMax),
  })

  const slots = transport === 'guide' ? 2 : 1

  return refCount + slots
}

/**
 * Blocks when the model takes fewer images than the mask transport needs.
 * The source and the guide image are never dropped, and no partial ref list is sent.
 */
export function imageCountBlockReason(params: ImageCountBlockParams): string | null {
  const limit = imageReferenceMax(params.preset)

  if (transportNeed(params) <= limit) {
    return null
  }

  return `This model takes up to ${String(limit)} images. Remove a reference or an area.`
}
