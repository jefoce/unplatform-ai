import { isNil, uniq } from 'lodash-es'
import { z } from 'zod'

import type { ImagePreset } from '../presets/image/types'
import { type RefSlot, renderPromptForApi } from '../prompt-tokens'
import { MASK_LIMIT } from '../tools/mask/masks'
import type { MaskTransport } from './transport'

/**
 * One numbered area, its stored mask PNG and the refs linked to it.
 */
export const MaskRegionSchema = z.object({
  index: z.number().int().min(1).max(MASK_LIMIT),
  maskId: z.string().min(1),
  refIds: z.array(z.string().min(1)),
})

export type MaskRegion = z.infer<typeof MaskRegionSchema>

/**
 * One region per mask slot, with no links yet.
 */
export function regionsFromCount(count: number): MaskRegion[] {
  const size = Math.min(Math.max(0, count), MASK_LIMIT)

  return Array.from({ length: size }, (_value, offset) => {
    return { index: offset + 1, maskId: `mask-${String(offset + 1)}`, refIds: [] }
  })
}

/**
 * Native masks win when the model declares them, otherwise the guide carries them.
 */
export interface MaskTransportParams {
  maskMax?: number
  apiTransport?: MaskTransport
}

export function maskTransportFor(params: MaskTransportParams): MaskTransport {
  const { maskMax, apiTransport } = params

  if (!isNil(maskMax) && maskMax > 0) {
    return 'native'
  }

  if (apiTransport === 'native') {
    return 'native'
  }

  return 'guide'
}

export interface LinkRegionRefParams {
  regions: readonly MaskRegion[]
  regionIndex: number
  refId: string
}

/**
 * A ref links to one region only, so the old link is dropped on collision.
 */
export function linkRegionRef(params: LinkRegionRefParams): MaskRegion[] {
  const { regions, regionIndex, refId } = params

  return regions.map((region) => {
    const refIds = region.refIds.filter((id) => {
      return id !== refId
    })

    if (region.index !== regionIndex) {
      return { ...region, refIds }
    }

    return { ...region, refIds: uniq([...refIds, refId]) }
  })
}

export interface UnlinkRegionRefParams {
  regions: readonly MaskRegion[]
  regionIndex: number
  refId: string
}

export function unlinkRegionRef(params: UnlinkRegionRefParams): MaskRegion[] {
  const { regions, regionIndex, refId } = params

  return regions.map((region) => {
    if (region.index !== regionIndex) {
      return region
    }

    return {
      ...region,
      refIds: region.refIds.filter((id) => {
        return id !== refId
      }),
    }
  })
}

export function regionRefs(regions: readonly MaskRegion[], regionIndex: number): string[] {
  const region = regions.find((entry) => {
    return entry.index === regionIndex
  })

  return region?.refIds ?? []
}

export function regionForRef(
  regions: readonly MaskRegion[],
  refId: string,
): MaskRegion | undefined {
  return regions.find((region) => {
    return region.refIds.includes(refId)
  })
}

/**
 * Numbered 1..8, no repeats, at most one region per mask.
 */
export function isValidRegionCount(regions: readonly MaskRegion[]): boolean {
  if (regions.length > MASK_LIMIT) {
    return false
  }

  const indexes = regions.map((region) => {
    return region.index
  })

  const masks = regions.map((region) => {
    return region.maskId
  })

  const isInRange = indexes.every((index) => {
    return index >= 1 && index <= MASK_LIMIT
  })

  return isInRange && uniq(indexes).length === indexes.length && uniq(masks).length === masks.length
}

interface RegionLineParams {
  region: MaskRegion
  preset: ImagePreset
  slots: Map<string, RefSlot>
}

function regionLine(params: RegionLineParams): string {
  const { region, preset, slots } = params

  const fromRefs = region.refIds.flatMap((refId) => {
    const slot = slots.get(refId)

    if (isNil(slot)) {
      return []
    }

    return `<use ${renderPromptForApi(`@Image ${String(slot.n)}`, preset)}>`
  })

  let body = '<describe the change>'

  if (fromRefs.length > 0) {
    body = fromRefs.join(', ')
  }

  return `Area ${String(region.index)}: ${body}`
}

const GUIDE_HEADER =
  'Edit only the numbered areas marked in the guide image. Keep everything else unchanged.'

const GUIDE_FOOTER = 'Do not draw the outlines or numbers.'

export interface BuildMaskGuidePromptParams {
  preset: ImagePreset
  regions: readonly MaskRegion[]
  slots: Map<string, RefSlot>
  transport: MaskTransport
}

/**
 * Guide transport adds the guide wording, native masks keep only the area lines.
 */
export function buildMaskGuidePrompt(params: BuildMaskGuidePromptParams): string {
  const { preset, regions, slots, transport } = params

  const lines = [...regions]
    .sort((left, right) => {
      return left.index - right.index
    })
    .map((region) => {
      return regionLine({ region, preset, slots })
    })

  if (transport === 'native') {
    return lines.join('\n')
  }

  return [GUIDE_HEADER, ...lines, GUIDE_FOOTER].join('\n')
}
