'use client'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'

import { EditStripRow } from './EditStripRow'

interface EditStripListProps {
  rows: EditTreeRow[]
  coverId: string
  onSetCover: (version: EditVersion) => void
  onDelete: (version: EditVersion) => void
  onDetach: (version: EditVersion) => void
}

/**
 * Rows in strip order with their callbacks.
 */
export function EditStripList(props: EditStripListProps) {
  const { rows, coverId } = props

  return (
    <ul className="flex flex-col gap-0.5">
      {rows.map((row) => {
        return (
          <EditStripRow
            key={row.version.id}
            row={row}
            isCover={row.version.id === coverId}
            onSetCover={props.onSetCover}
            onDelete={props.onDelete}
            onDetach={props.onDetach}
          />
        )
      })}
    </ul>
  )
}
