import { isNil, orderBy } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { flattenVersionTree } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { thumbUrl } from '@/lib/api/media-urls'

export interface RefVersionRow {
  version: EditVersion
  number: number
  label: string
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
 * Size label for one version, null when it has no dimensions.
 */
export function refVersionSize(version: EditVersion): string | null {
  const { width, height } = version

  if (width <= 0 || height <= 0) {
    return null
  }

  return `${String(width)} \u00d7 ${String(height)}`
}
