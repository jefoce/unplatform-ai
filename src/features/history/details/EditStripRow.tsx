'use client'

import { isNil } from 'lodash-es'
import { Image as ImageIcon, Trash2 } from 'lucide-react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { isMaskEditVersion } from '@/lib/mask-version-edit'
import { Button } from '@/ui/Button'
import { MaskVersionEditButton } from '@/ui/MaskVersionEditButton'

import { EditStripOpenButton } from './EditStripOpenButton'
import { VersionPrice } from './VersionPrice'

interface EditStripRowProps {
  row: EditTreeRow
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
 * The compact Video list row keeps both actions.
 */
export function EditStripRow(props: EditStripRowProps) {
  const { row, isCover, isCurrent, isCompact } = props
  const { version } = row
  const isCompleted = version.status === 'completed'
  const isOriginal = isNil(version.parentId)

  const handleSetCover = () => {
    props.onSetCover(version)
  }

  const handleDelete = () => {
    props.onDelete(version)
  }

  let editSlot = <span data-edit-slot="" data-edit-empty="" aria-hidden className="size-7" />

  if (isMaskEditVersion(version)) {
    editSlot = <MaskVersionEditButton version={version} />
  }

  return (
    <li
      data-edit-version={version.id}
      data-edit-child={Boolean(row.isChild)}
      data-edit-cover={Boolean(isCover)}
      data-edit-current={Boolean(isCurrent)}
      data-edit-status={version.status}
      className={cn(
        'group/row flex h-10 items-center gap-1.5 rounded-control px-2 py-1.5',
        isCover && 'bg-hover',
        isCurrent && 'bg-hover-strong',
      )}
    >
      <EditStripOpenButton
        row={row}
        isCurrent={isCurrent}
        onOpen={props.onOpen}
        onPreview={props.onPreview}
      />
      <VersionPrice version={version} />
      {!isCompact && isCover && <span className="text-xxs text-fg-2">Cover</span>}
      {editSlot}
      {isOriginal && <span aria-hidden className="size-7" />}
      {!isOriginal && (
        <Button
          size="sm"
          variant="ghost"
          className="size-7 px-0 text-danger hover:bg-danger/10"
          aria-label={`Delete ${row.label}`}
          onClick={handleDelete}
        >
          <Trash2 size={14} aria-hidden />
        </Button>
      )}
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
    </li>
  )
}
