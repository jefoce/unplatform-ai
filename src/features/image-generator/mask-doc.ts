import { difference, flatMap, isEmpty, isNil } from 'lodash-es'

import { MASK_COMPOSITE_FEATHER_PX } from '@/core/constants'
import {
  MASK_DRAFT_SCHEMA_VERSION,
  type MaskArea,
  type MaskAreaRect,
  type MaskAreaShape,
  type MaskDoc,
  maskRefUsages,
} from '@/core/mask/areas'
import { maskBlendingOf } from '@/core/mask/blending'
import { maskTransportForPreset } from '@/core/mask/images'
import { type MaskRegion } from '@/core/mask/regions'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageMaskMode } from '@/core/schemas/image-record'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { deleteMaskFiles } from '@/lib/api/masks'
import { toastError } from '@/lib/notify'

interface MaskDraftFields {
  maskPrimaryImageId?: string | null
  maskDoc?: MaskDoc | null
  masks?: string[]
}

/**
 * A draft carries a mask when it has a primary, a doc, or stored mask images.
 */
export function hasMaskDraft(draft: MaskDraftFields): boolean {
  return !isNil(draft.maskPrimaryImageId) || !isNil(draft.maskDoc) || !isEmpty(draft.masks)
}

/**
 * Refs in use, in the order their first area appears.
 */
export function maskRefIdsOf(doc: MaskDoc | null): string[] {
  if (isNil(doc)) {
    return []
  }

  return maskRefUsages(doc).map((usage) => {
    return usage.refId
  })
}

/**
 * One region per painted area, in area order, with the area's ref link.
 */
export function maskRegionsOf(doc: MaskDoc | null): MaskRegion[] {
  if (isNil(doc)) {
    return []
  }

  const regions: MaskRegion[] = []

  for (const area of doc.areas) {
    if (isNil(area.maskFile)) {
      continue
    }

    const refIds: string[] = []

    if (!isNil(area.refId)) {
      refIds.push(area.refId)
    }

    regions.push({ index: regions.length + 1, maskId: area.maskFile, refIds })
  }

  return regions
}

/**
 * Mirrors the links of one document into the shared region store.
 */
export function setMaskRegionsOfDoc(doc: MaskDoc | null): void {
  useMaskRegionsStore.setState({ regions: maskRegionsOf(doc) })
}

interface MaskModeFromDocParams {
  preset: ImagePreset
  doc: MaskDoc | null
  feather: number | undefined
}

/**
 * Mask mode for the current areas, keeping a restored feather when present.
 */
export function maskModeFromDoc(params: MaskModeFromDocParams): ImageMaskMode {
  const { preset, doc, feather } = params
  const regions = maskRegionsOf(doc)

  return {
    transport: maskTransportForPreset(preset, regions.length),
    feather: feather ?? MASK_COMPOSITE_FEATHER_PX,
    blending: maskBlendingOf(doc?.blending),
    regions,
  }
}

/**
 * Stored brush PNGs of the document, in area order.
 */
export function maskDocFiles(doc: MaskDoc | null): string[] {
  if (isNil(doc)) {
    return []
  }

  return flatMap(doc.areas, (area) => {
    if (isNil(area.maskFile)) {
      return []
    }

    return [area.maskFile]
  })
}

interface AreaForFileParams {
  doc: MaskDoc
  file: string
  region: MaskRegion | undefined
  rect: MaskAreaRect | null | undefined
  shape: MaskAreaShape | undefined
  prompt: string | undefined
  hasEditorRegions: boolean
}

function areaForFile(params: AreaForFileParams): MaskArea {
  const { doc, file, region, rect, shape, prompt, hasEditorRegions } = params

  const existing = doc.areas.find((entry) => {
    return entry.maskFile === file
  })

  const regionRefId = region?.refIds[0]

  return {
    id: file,
    shape: shape ?? existing?.shape ?? 'brush',
    rect: rect ?? areaRect(existing),
    maskFile: file,
    refId: areaRefId({ existing, regionRefId, hasEditorRegions }),
    refVersionId: existing?.refVersionId ?? null,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    prompt: areaPrompt(existing, prompt),
  }
}

function areaPrompt(
  existing: MaskArea | undefined,
  prompt: string | undefined,
): string | undefined {
  if (!isNil(prompt)) {
    return prompt
  }

  return existing?.prompt
}

function areaRect(existing: MaskArea | undefined): MaskAreaRect | null {
  if (isNil(existing)) {
    return null
  }

  return existing.rect
}

interface AreaRefIdParams {
  existing: MaskArea | undefined
  regionRefId: string | undefined
  hasEditorRegions: boolean
}

function areaRefId(params: AreaRefIdParams): string | null {
  const { existing, regionRefId, hasEditorRegions } = params

  if (hasEditorRegions) {
    return regionRefId ?? null
  }

  // Stored draft areas win over a stale region list, so a removed ref cannot return.
  if (!isNil(existing)) {
    return existing.refId
  }

  return regionRefId ?? null
}

interface DocWithFilesParams {
  doc: MaskDoc
  files: string[]
  regions: readonly MaskRegion[]
  rects?: readonly (MaskAreaRect | null)[]
  shapes?: readonly MaskAreaShape[]
  prompts?: readonly (string | undefined)[]
  refs?: readonly MaskEditorRef[]
  hasEditorRegions?: boolean
}

/**
 * Empty area that carries a reference which no painted area uses.
 */
/**
 * Empty document that starts a mask session.
 */
export function emptyMaskDoc(
  primaryImageId: string,
  primaryVersionId: string | null = null,
): MaskDoc {
  return {
    schemaVersion: MASK_DRAFT_SCHEMA_VERSION,
    primaryImageId,
    primaryVersionId,
    areas: [],
  }
}

export function refPlaceholder(refId: string): MaskArea {
  return {
    id: `ref-${refId}`,
    shape: 'brush',
    rect: null,
    maskFile: null,
    refId,
    refVersionId: null,
    createdAt: new Date().toISOString(),
  }
}

/**
 * Rebuilds the areas for freshly stored files, keeping the editor region links.
 */
export function docWithFiles(params: DocWithFilesParams): MaskDoc {
  const { doc, files, regions, rects, shapes, prompts, refs, hasEditorRegions = false } = params

  const areas = files.map((file, offset) => {
    return areaForFile({
      doc,
      file,
      region: regions[offset],
      rect: rects?.[offset],
      shape: shapes?.[offset],
      prompt: prompts?.[offset],
      hasEditorRegions,
    })
  })

  const used = new Set<string>()

  for (const area of areas) {
    if (!isNil(area.refId)) {
      used.add(area.refId)
    }
  }

  const placeholders: MaskArea[] = []

  for (const ref of refs ?? []) {
    if (!used.has(ref.id)) {
      placeholders.push(refPlaceholder(ref.id))
    }
  }

  return { ...doc, areas: [...areas, ...placeholders] }
}

/**
 * Deletes the stored brush PNGs of a document, best effort.
 * Files the kept document still uses stay.
 */
export function discardMaskFiles(doc: MaskDoc | null, kept: MaskDoc | null = null): void {
  const files = difference(maskDocFiles(doc), maskDocFiles(kept))

  if (isEmpty(files)) {
    return
  }

  void deleteMaskFiles(files).catch(toastError)
}

/**
 * Unlinks a ref and drops the placeholder areas that only carried it.
 */
export function docRemovingRef(doc: MaskDoc, refId: string): MaskDoc {
  const areas = doc.areas.flatMap((area) => {
    if (area.refId !== refId) {
      return [area]
    }

    if (isNil(area.maskFile)) {
      return []
    }

    return [{ ...area, refId: null, refVersionId: null }]
  })

  return { ...doc, areas }
}
