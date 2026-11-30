'use client'

import { CopyPlus, Image as ImageIcon, Trash2 } from 'lucide-react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'

import { EditStripOpenButton } from './EditStripOpenButton'

interface EditStripRowProps {
  row: EditTreeRow
  isCover: boolean
  isCurrent: boolean
  isCompact: boolean
  onOpen: (version: EditVersion) => void
  onPreview: (version: EditVersion | null) => void
  onSetCover: (version: EditVersion) => void
  onDelete: (version: EditVersion) => void
  onDetach: (version: EditVersion) => void
}

/**
 * One version row: status dot, label and its actions.
 * A compact row in the Video list keeps the label readable and drops the actions.
 */
export function EditStripRow(props: EditStripRowProps) {
  const { row, isCover, isCurrent, isCompact } = props
  const { version } = row
  const isCompleted = version.status === 'completed'

  const handleSetCover = () => {
    props.onSetCover(version)
  }

  const handleDelete = () => {
    props.onDelete(version)
  }

  const handleDetach = () => {
    props.onDetach(version)
  }

  return (
    <li
      data-edit-version={version.id}
      data-edit-cover={Boolean(isCover)}
      data-edit-current={Boolean(isCurrent)}
      data-edit-status={version.status}
      className={cn(
        'group/row flex items-center gap-1.5 rounded-lg px-2 py-1',
        isCover && 'bg-white/5',
        isCurrent && 'bg-white/10',
      )}
    >
      <EditStripOpenButton row={row} onOpen={props.onOpen} onPreview={props.onPreview} />
      {!isCompact && isCover && <span className="text-xxs text-fg-2">Cover</span>}
      {!isCompact && (
        <>
          <Button
            size="sm"
            variant="ghost"
            className="size-7 px-0"
            aria-label={`Set ${row.label} as cover`}
            disabled={!isCompleted || isCover}
            onClick={handleSetCover}
          >
            <ImageIcon size={14} aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="size-7 px-0"
            aria-label={`Save ${row.label} as a new card`}
            disabled={!isCompleted}
            onClick={handleDetach}
          >
            <CopyPlus size={14} aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="size-7 px-0 text-danger hover:bg-danger/10"
            aria-label={`Delete ${row.label}`}
            onClick={handleDelete}
          >
            <Trash2 size={14} aria-hidden />
          </Button>
        </>
      )}
    </li>
  )
}
