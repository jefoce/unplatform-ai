import { isNil, orderBy } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { flattenVersionTree } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { thumbUrl } from '@/lib/api/media-urls'

export const REF_VERSION_PREVIEW_MAX = 480

export interface RefVersionRow {
  version: EditVersion
  number: number
  label: string
}

export interface RefVersionPreviewSize {
  width: number
  height: number
}

interface RefVersionThumbParams {
  recordId: string
  version: EditVersion
  w: number
}

/**
 * Thumbnail URL for one edit version of a record.
 */
export function refVersionThumb(params: RefVersionThumbParams): string {
  const { recordId, version, w } = params
  const ref = editCoverRef({ recordId, versionId: version.id })

  return thumbUrl({ ref, w, v: version.createdAt })
}

/**
 * Pinned version first, then the rest newest first.
 */
export function refVersionRows(stack: EditStack, usedId: string | null): RefVersionRow[] {
  const rows: RefVersionRow[] = flattenVersionTree(stack.versions).map((row) => {
    return { version: row.version, number: row.number, label: row.label }
  })

  const wanted = usedId ?? stack.coverId

  const used = rows.find((row) => {
    return row.version.id === wanted
  })

  if (isNil(used)) {
    return orderBy(
      rows,
      (row) => {
        return row.version.createdAt
      },
      'desc',
    )
  }

  const others = rows.filter((row) => {
    return row.version.id !== used.version.id
  })

  return [
    used,
    ...orderBy(
      others,
      (row) => {
        return row.version.createdAt
      },
      'desc',
    ),
  ]
}

/**
 * One fixed preview box for the whole list, as wide as the widest version.
 * Hovering any version draws inside it, so the list never resizes.
 */
export function refVersionPreviewBox(rows: readonly RefVersionRow[]): RefVersionPreviewSize {
  let widest: EditVersion | null = null
  let best = 0

  for (const row of rows) {
    const { width, height } = row.version

    if (width <= 0 || height <= 0) {
      continue
    }

    if (width / height > best) {
      best = width / height
      widest = row.version
    }
  }

  if (isNil(widest)) {
    return { width: REF_VERSION_PREVIEW_MAX, height: REF_VERSION_PREVIEW_MAX }
  }

  return refVersionPreviewSize(widest)
}

/**
 * Pixel size of the large preview for one version.
 * The version column uses the same height so it never grows past the image.
 */
export function refVersionPreviewSize(version: EditVersion): RefVersionPreviewSize {
  const width = version.width > 0 ? version.width : REF_VERSION_PREVIEW_MAX
  const height = version.height > 0 ? version.height : REF_VERSION_PREVIEW_MAX
  const scale = Math.min(1, REF_VERSION_PREVIEW_MAX / Math.max(width, height))

  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * Size label for one version, null when it has no dimensions.
 */
export function refVersionSize(version: EditVersion): string | null {
  const { width, height } = version

  if (width <= 0 || height <= 0) {
    return null
  }

  return `${String(width)} \u00d7 ${String(height)}`
}
