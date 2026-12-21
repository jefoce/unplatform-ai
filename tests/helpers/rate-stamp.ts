import { isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'
import type { PriceLine } from '@/core/pricing/line-types'
import { parseImagePricingSkus } from '@/core/pricing/lines'

/**
 * Reference fingerprint of sorted provider lines, matching core rateStampOf.
 */
export function testRateStampOf(lines: readonly PriceLine[]): string | null {
  if (lines.length === 0) {
    return null
  }

  const entries = lines.map((line) => {
    const { dims } = line

    return [
      line.billable,
      line.unit,
      String(line.rateUsd),
      dims.resolution ?? '',
      dims.quality ?? '',
      dims.audio === undefined ? '' : String(dims.audio),
      dims.videoInput === undefined ? '' : String(dims.videoInput),
    ].join('|')
  })

  entries.sort()

  return entries.join('\n')
}

/**
 * Fallback-line rate stamp for an image preset.
 */
export function imageFallbackRateStamp(preset: ImagePreset): string {
  const lines = parseImagePricingSkus(primaryBinding(preset).pricing.fallback).lines
  const stamp = testRateStampOf(lines)

  if (isNil(stamp)) {
    throw new Error(`Missing fallback rate stamp for ${preset.id}`)
  }

  return stamp
}
