'use client'

import { isNil } from 'lodash-es'

import { buildMaskGuidePrompt } from '@/core/mask/regions'
import { maskTransportFor } from '@/core/mask/transport'
import type { ImagePreset } from '@/core/presets/image/types'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

interface MaskPromptState {
  maskPrimaryImageId: string | null | undefined
  maskRefIds: string[]
}

/**
 * Guide prompt for the current primary and extra refs, with editor regions.
 */
export function maskGuidePromptFor(preset: ImagePreset, state: MaskPromptState): string {
  const referenceIds = [state.maskPrimaryImageId, ...state.maskRefIds].filter(
    (id): id is string => {
      return !isNil(id)
    },
  )

  const slots = new Map(
    referenceIds.map((id, offset) => {
      return [id, { kind: 'image' as const, n: offset + 1 }] as const
    }),
  )

  const regions = useMaskRegionsStore.getState().regions

  return buildMaskGuidePrompt({
    preset,
    regions,
    slots,
    transport: maskTransportFor({
      maskMax: preset.maskMax,
      maskPrompts: preset.maskPrompts,
      hasMasksV2Feature: preset.maskPrompts,
      apiTransport: preset.maskTransport,
      areaCount: regions.length,
    }),
  })
}
