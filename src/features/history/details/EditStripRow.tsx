'use client'

import { isNil } from 'lodash-es'
import { Image as ImageIcon, Trash2 } from 'lucide-react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { isMaskEditVersion } from '@/lib/mask-version-edit'
import { Button } from '@/ui/Button'
import { MaskVersionEditButton } from '@/ui/MaskVersionEditButton'
import { Tooltip } from '@/ui/Tooltip'

import { EditStripOpenButton } from './EditStripOpenButton'
import { VersionCopyButton } from './VersionCopyButton'

interface EditStripRowProps {
  row: EditTreeRow
  isCover: boolean
  isCurrent: boolean
  recordKind: RecordKind
  isCompact: boolean
  onOpen: (versionId: string) => void
  onPreview: (version: EditVersion | null) => void
  onCopy: (version: EditVersion) => void
  onSetCover: (version: EditVersion) => void
  onDelete: (version: EditVersion) => void
}

function hasEditSlot(isMaskEdit: boolean, isCompact: boolean): boolean {
  return !isMaskEdit && !isCompact
}

function hasOriginalSpacer(isOriginal: boolean, isCompact: boolean): boolean {
  return isOriginal && !isCompact
}

function failureReasonOf(version: EditVersion): string | null {
  if (version.status !== 'failed') {
    return null
  }

  return version.error ?? 'This version failed'
}

/**
 * One version row: status dot, label and its actions.
 * The compact Video list row keeps both actions.
 */
export function EditStripRow(props: EditStripRowProps) {
  const { row, isCover, isCurrent, recordKind, isCompact } = props
  const { version } = row
  const isCompleted = version.status === 'completed'
  const isMaskEdit = isMaskEditVersion(version)
  const isOriginal = isNil(version.parentId)
  const isEditSlotVisible = hasEditSlot(isMaskEdit, isCompact)
  const isSpacerVisible = hasOriginalSpacer(isOriginal, isCompact)
  const coverTooltip = isCover ? 'Cover' : 'Set as cover'

  const failureReason = failureReasonOf(version)

  const handleSetCover = () => {
    if (isCover) {
      return
    }

    props.onSetCover(version)
  }

  const handleDelete = () => {
    props.onDelete(version)
  }

  const content = (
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
      <div className="relative flex min-w-0 flex-1">
        <EditStripOpenButton
          row={row}
          isCurrent={isCurrent}
          isCompact={isCompact}
          onOpen={props.onOpen}
          onPreview={props.onPreview}
        />
        <VersionCopyButton row={row} recordKind={recordKind} onCopy={props.onCopy} />
      </div>
      {isMaskEdit && <MaskVersionEditButton version={version} />}
      {isEditSlotVisible && (
        <span data-edit-slot="" data-edit-empty="" aria-hidden className="size-7" />
      )}
      {isSpacerVisible && <span aria-hidden className="size-7" />}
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
      <Tooltip content={coverTooltip}>
        <Button
          size="sm"
          variant="ghost"
          className={cn('size-7 px-0', isCover && 'text-accent')}
          aria-label={`Set ${row.label} as cover`}
          aria-pressed={isCover}
          disabled={!isCompleted}
          onClick={handleSetCover}
        >
          <ImageIcon size={14} aria-hidden />
        </Button>
      </Tooltip>
    </li>
  )

  if (isNil(failureReason)) {
    return content
  }

  return <Tooltip content={failureReason}>{content}</Tooltip>
}
