'use client'

import { Image as ImageIcon, Trash2 } from 'lucide-react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'

import { EditStripOpenButton } from './EditStripOpenButton'

interface EditStripRowProps {
  row: EditTreeRow
  recordKind: RecordKind
  isCover: boolean
  isCurrent: boolean
  isCompact: boolean
  onOpen: (versionId: string) => void
  onPreview: (version: EditVersion | null) => void
  onSetCover: (version: EditVersion) => void
  onDelete: (version: EditVersion) => void
}

/**
 * One version row: status dot, label and its actions.
 * A compact row in the Video list keeps the label readable and drops the actions.
 */
export function EditStripRow(props: EditStripRowProps) {
  const { row, isCover, isCurrent, isCompact } = props
  const { version } = row
  const isCompleted = version.status === 'completed'
  const isVideo = props.recordKind === 'video'

  const handleSetCover = () => {
    props.onSetCover(version)
  }

  const handleDelete = () => {
    props.onDelete(version)
  }

  return (
    <li
      data-edit-version={version.id}
      data-edit-cover={Boolean(isCover)}
      data-edit-current={Boolean(isCurrent)}
      data-edit-status={version.status}
      className={cn(
        'group/row flex h-10 items-center gap-1.5 rounded-control px-2 py-1.5',
        isCover && 'bg-hover',
        isCurrent && 'bg-hover-strong',
      )}
    >
      <EditStripOpenButton row={row} onOpen={props.onOpen} onPreview={props.onPreview} />
      {!isCompact && isCover && <span className="text-xxs text-fg-2">Cover</span>}
      {!isCompact && (
        <>
          {!isVideo && (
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
          )}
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
