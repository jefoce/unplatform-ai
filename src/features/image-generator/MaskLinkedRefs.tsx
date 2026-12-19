'use client'

import { isEmpty } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { referenceUploads } from '@/features/generator/references/reference-notes'

import { MaskLinkedQuarter } from './MaskLinkedQuarter'

const QUARTER_COUNT = 4
const OVERFLOW_VISIBLE = 3

interface MaskLinkedRefsProps {
  refIds: string[]
  uploadsById: UploadsById
}

/**
 * Linked mask refs as a 2x2 quad, with an overflow count on the last quarter.
 */
export function MaskLinkedRefs(props: MaskLinkedRefsProps) {
  const { refIds, uploadsById } = props
  const uploads = referenceUploads(refIds, uploadsById)

  if (isEmpty(uploads)) {
    return null
  }

  const isOverflow = uploads.length > QUARTER_COUNT
  let visible = uploads.slice(0, QUARTER_COUNT)

  if (isOverflow) {
    visible = uploads.slice(0, OVERFLOW_VISIBLE)
  }

  return (
    <div
      data-mask-linked-refs
      className="grid size-16 shrink-0 grid-cols-2 content-start justify-center gap-0.5"
    >
      {visible.map((upload) => {
        return <MaskLinkedQuarter key={upload.id} upload={upload} uploads={uploads} />
      })}

      {isOverflow && (
        <span className="flex size-7 items-center justify-center rounded-chip bg-scrim/60 text-xxs font-semibold text-fg tabular-nums">
          {`+${String(uploads.length - OVERFLOW_VISIBLE)}`}
        </span>
      )}
    </div>
  )
}
