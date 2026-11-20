'use client'

import { isNil } from 'lodash-es'
import { CopyPlus, Image as ImageIcon, Trash2 } from 'lucide-react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { formatSecondsShort } from '@/lib/format'
import { Button } from '@/ui/Button'

import { EditStripThumb } from './EditStripThumb'

interface EditStripRowProps {
  row: EditTreeRow
  isCover: boolean
  onSetCover: (version: EditVersion) => void
  onDelete: (version: EditVersion) => void
  onDetach: (version: EditVersion) => void
}

/** One version row: status dot, label and its three actions. */
export function EditStripRow(props: EditStripRowProps) {
  const { row, isCover } = props
  const { version } = row
  const isFailed = version.status === 'failed'
  const isCompleted = version.status === 'completed'
  const dotClass = isFailed ? 'bg-danger' : 'bg-fg-3'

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
      data-edit-status={version.status}
      className={cn(
        'group/row flex items-center gap-1.5 rounded-lg px-2 py-1.5',
        row.indent > 0 && 'ml-4',
        isCover && 'bg-white/5',
      )}
    >
      {isCompleted && <EditStripThumb version={version} />}
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dotClass)} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-fg">{row.label}</p>
        {!isNil(row.fromNumber) && <p className="text-xxs text-fg-3">from V{row.fromNumber}</p>}
        {!isNil(version.durationSec) && (
          <p data-version-duration className="text-xxs text-fg-3">
            {formatSecondsShort(version.durationSec)}
          </p>
        )}
      </div>
      {isCover && <span className="text-xxs text-fg-2">Cover</span>}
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
    </li>
  )
}
