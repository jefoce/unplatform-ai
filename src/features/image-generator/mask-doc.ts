import { flatMap, isNil } from 'lodash-es'

import {
  type MaskArea,
  type MaskAreaRect,
  type MaskAreaShape,
  type MaskDoc,
  maskRefUsages,
} from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import { deleteMaskFiles } from '@/lib/api/masks'
import { toastError } from '@/lib/notify'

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
}

function areaForFile(params: AreaForFileParams): MaskArea {
  const { doc, file, region, rect, shape } = params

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
  }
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
}

/**
 * Rebuilds the areas for freshly stored files, keeping the editor region links.
 */
export function docWithFiles(params: DocWithFilesParams): MaskDoc {
  const { doc, files, regions, rects, shapes } = params

  const areas = files.map((file, offset) => {
    return areaForFile({
      doc,
      file,
      region: regions[offset],
      rect: rects?.[offset],
      shape: shapes?.[offset],
    })
  })

  return { ...doc, areas }
}

/**
 * Drops ref links past the cap, keeping every area.
 */
export function docTrimmedToRefs(doc: MaskDoc, max: number): MaskDoc {
  const keep = new Set(maskRefIdsOf(doc).slice(0, Math.max(0, max)))

  return {
    ...doc,
    areas: doc.areas.map((area) => {
      if (isNil(area.refId) || keep.has(area.refId)) {
        return area
      }

      return { ...area, refId: null, refVersionId: null }
    }),
  }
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
