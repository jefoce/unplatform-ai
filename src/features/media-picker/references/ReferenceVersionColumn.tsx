'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'

import type { RefVersionRow } from './reference-versions'
import { ReferenceVersionRow } from './ReferenceVersionRow'

interface ReferenceVersionColumnProps {
  recordId: string
  rows: RefVersionRow[]
  usedId: string
  height: number
  onHover: (version: EditVersion) => void
  onHoverEnd: () => void
  onSelect: (versionId: string) => void
}

/**
 * Scrollable version list sized to the preview image.
 * The bottom fade shows only when the list overflows.
 */
export function ReferenceVersionColumn(props: ReferenceVersionColumnProps) {
  const { recordId, rows, usedId, height } = props
  const [hasOverflow, setHasOverflow] = useState(false)

  // The popover content mounts after the open effect, so measure when the ref attaches.
  const measureList = (node: HTMLDivElement | null): void => {
    if (isNil(node)) {
      return
    }

    requestAnimationFrame(() => {
      setHasOverflow(node.scrollHeight > node.clientHeight + 1)
    })
  }

  return (
    <div data-version-list className="relative w-56 shrink-0" style={{ height }}>
      <div ref={measureList} className="flex size-full flex-col overflow-y-auto pr-0.5">
        {rows.map((row) => {
          return (
            <ReferenceVersionRow
              key={row.version.id}
              recordId={recordId}
              row={row}
              isUsed={row.version.id === usedId}
              onHover={props.onHover}
              onHoverEnd={props.onHoverEnd}
              onSelect={props.onSelect}
            />
          )
        })}
      </div>

      {hasOverflow && (
        <span
          data-version-fade
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t from-glass-menu to-transparent linux:from-page-2"
        />
      )}
    </div>
  )
}
