import { flatMap, isEmpty, isNil } from 'lodash-es'

import {
  MASK_DRAFT_SCHEMA_VERSION,
  type MaskArea,
  type MaskAreaRect,
  type MaskAreaShape,
  type MaskDoc,
  maskRefUsages,
} from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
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
}

function areaForFile(params: AreaForFileParams): MaskArea {
  const { doc, file, region, rect, shape, prompt } = params

  const existing = doc.areas.find((entry) => {
    return entry.maskFile === file
  })

  const regionRefId = region?.refIds[0]

  return {
    id: file,
    shape: shape ?? existing?.shape ?? 'brush',
    rect: rect ?? areaRect(existing),
    maskFile: file,
    refId: areaRefId(existing, regionRefId),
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

function areaRefId(existing: MaskArea | undefined, regionRefId: string | undefined): string | null {
  if (!isNil(regionRefId)) {
    return regionRefId
  }

  if (isNil(existing)) {
    return null
  }

  return existing.refId
}

interface DocWithFilesParams {
  doc: MaskDoc
  files: string[]
  regions: readonly MaskRegion[]
  rects?: readonly (MaskAreaRect | null)[]
  shapes?: readonly MaskAreaShape[]
  prompts?: readonly (string | undefined)[]
  refs?: readonly MaskEditorRef[]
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
  const { doc, files, regions, rects, shapes, prompts, refs } = params

  const areas = files.map((file, offset) => {
    return areaForFile({
      doc,
      file,
      region: regions[offset],
      rect: rects?.[offset],
      shape: shapes?.[offset],
      prompt: prompts?.[offset],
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
 */
export function discardMaskFiles(doc: MaskDoc | null): void {
  const files = maskDocFiles(doc)

  if (files.length === 0) {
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
