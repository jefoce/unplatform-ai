import { isEmpty, isFunction, isNil } from 'lodash-es'

import type { MaskArea, MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import { blankMask, maskHasContent } from '@/core/tools/mask/masks'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { clampRect, maskBoundingRect, rectMask } from './mask-area-geometry'

export interface MaskMagicOutlineState {
  mask: Uint8Array
  key: number
}

export interface MaskAreaItem {
  id: string
  shape: MaskAreaShape
  rect: MaskAreaRect | null
  refId: string | null
  refVersionId: string | null
  prompt?: string
  mask: Uint8Array | null
}

export interface MaskAreaVersion {
  id: string
  label: string
}

export interface MaskAreaSize {
  width: number
  height: number
}

export interface MaskAreaActions {
  versions: MaskAreaVersion[]
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetVersion: (id: string, versionId: string) => void
  onSetPrompt: (id: string, prompt: string) => void
  onDelete: (id: string) => void
}

export interface NewAreaParams {
  shape: MaskAreaShape
  rect: MaskAreaRect | null
  mask: Uint8Array | null
  refId: string | null
  refVersionId: string | null
  prompt?: string
}

export interface MaskRefReplaceParams {
  refId: string
  nextRefId: string
  versionId: string | null
}

export interface MaskOfAreaParams {
  area: MaskAreaItem
  width: number
  height: number
}

export interface WithMaskParams {
  areas: MaskAreaItem[]
  id: string | null
  mask: Uint8Array | null
}

export interface AreasFromMasksParams {
  masks: Uint8Array[]
  width: number
  height: number
  sourceAreas?: readonly MaskArea[]
}

export interface UpdateAreaParams {
  areas: MaskAreaItem[]
  id: string
  patch: Partial<MaskAreaItem>
}

function newAreaId(): string {
  if (typeof crypto !== 'undefined' && isFunction(crypto.randomUUID)) {
    return crypto.randomUUID()
  }

  return `area-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function areaOf(params: NewAreaParams): MaskAreaItem {
  const { shape, rect, mask, refId, refVersionId, prompt } = params

  return { id: newAreaId(), shape, rect, mask, refId, refVersionId, prompt }
}

export function withMask(params: WithMaskParams): MaskAreaItem[] {
  const { areas, id, mask } = params

  if (isNil(id)) {
    return areas
  }

  return areas.map((area) => {
    if (area.id !== id) {
      return area
    }

    return { ...area, mask }
  })
}

export function maskOfArea(params: MaskOfAreaParams): Uint8Array | null {
  const { area, width, height } = params

  if (!isNil(area.mask)) {
    return area.mask
  }

  if (area.shape === 'rect' && !isNil(area.rect)) {
    return rectMask({ rect: clampRect(area.rect), width, height })
  }

  return null
}

const REF_DEFAULT_BOX: MaskAreaRect = { x: 0.375, y: 0.375, w: 0.25, h: 0.25 }

interface RefRectParams {
  rect: MaskAreaRect | null
  mask: Uint8Array | null
  width: number
  height: number
}

/**
 * Box placement for an area that carries a reference image. Older records
 * stored no placement, so its painted bounds or a centered box fill the gap.
 */
export function refRectOf(params: RefRectParams): MaskAreaRect {
  const { rect, mask, width, height } = params

  if (!isNil(rect)) {
    return rect
  }

  if (!isNil(mask) && width > 0 && height > 0) {
    const bounds = maskBoundingRect({ mask, width, height })

    if (!isNil(bounds)) {
      return bounds
    }
  }

  return clampRect(REF_DEFAULT_BOX)
}

interface AreaMetaParams {
  source: MaskArea | undefined
  region: MaskRegion | undefined
  mask: Uint8Array
  width: number
  height: number
}

function areaMetaOf(params: AreaMetaParams): Omit<NewAreaParams, 'mask'> {
  const { source, region, mask, width, height } = params

  if (isNil(source)) {
    return {
      shape: 'brush',
      rect: null,
      refId: region?.refIds[0] ?? null,
      refVersionId: null,
    }
  }

  // The stored area wins even with no ref, a stale region link must not revive it.
  const refId = source.refId

  if (isNil(refId)) {
    return {
      shape: source.shape,
      rect: source.rect,
      refId,
      refVersionId: source.refVersionId,
      prompt: source.prompt,
    }
  }

  // A restored area ref is always an editable box, never a badge.
  return {
    shape: 'rect',
    rect: refRectOf({ rect: source.rect, mask, width, height }),
    refId,
    refVersionId: source.refVersionId,
    prompt: source.prompt,
  }
}

export function areasFromMasks(params: AreasFromMasksParams): MaskAreaItem[] {
  const { masks, width, height, sourceAreas } = params
  const regions = useMaskRegionsStore.getState().regions

  if (isEmpty(masks)) {
    return [
      areaOf({
        shape: 'brush',
        rect: null,
        mask: blankMask(width, height),
        refId: null,
        refVersionId: null,
      }),
    ]
  }

  return masks.map((mask, index) => {
    const region = regions.find((entry) => {
      return entry.index === index + 1
    })

    return areaOf({
      ...areaMetaOf({ source: sourceAreas?.[index], region, mask, width, height }),
      mask,
    })
  })
}

export function updateArea(params: UpdateAreaParams): MaskAreaItem[] {
  const { areas, id, patch } = params

  return areas.map((area) => {
    if (area.id !== id) {
      return area
    }

    return { ...area, ...patch }
  })
}

export function refUsageOf(areas: MaskAreaItem[]): Record<string, number> {
  const usage: Record<string, number> = {}

  for (const area of areas) {
    if (!isNil(area.refId)) {
      usage[area.refId] = (usage[area.refId] ?? 0) + 1
    }
  }

  return usage
}

interface NextMaskParams {
  area: MaskAreaItem | undefined
  width: number
  height: number
}

/**
 * Mask to load when an area is selected, blank when none is.
 */
export function nextMaskOf(params: NextMaskParams): Uint8Array {
  const { area, width, height } = params

  if (isNil(area)) {
    return blankMask(width, height)
  }

  return maskOfArea({ area, width, height }) ?? blankMask(width, height)
}

interface HasAreaContentParams {
  areas: MaskAreaItem[]
  activeId: string | null
  activeMask: Uint8Array | null
}

/**
 * True when any area mask has painted pixels.
 */
export function hasAreaContent(params: HasAreaContentParams): boolean {
  const { areas, activeId, activeMask } = params

  return areas.some((area) => {
    let mask = area.mask

    if (area.id === activeId) {
      mask = activeMask
    }

    return maskHasContent(mask)
  })
}
