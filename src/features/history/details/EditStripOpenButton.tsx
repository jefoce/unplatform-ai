'use client'

import { isNil } from 'lodash-es'
import { Link2 } from 'lucide-react'
import type { KeyboardEvent } from 'react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'

import { EditStripMeta } from './EditStripMeta'
import { EditStripThumb } from './EditStripThumb'

interface EditStripOpenButtonProps {
  row: EditTreeRow
  isCurrent: boolean
  isCompact: boolean
  onOpen: (versionId: string) => void
  onPreview: (version: EditVersion | null) => void
}

/**
 * Version row content that previews the version on hover and opens it on pick.
 */
export function EditStripOpenButton(props: EditStripOpenButtonProps) {
  const { row, isCurrent, isCompact } = props
  const { version } = row
  const isCompleted = version.status === 'completed'
  const isFailed = version.status === 'failed'
  const dotClass = isFailed ? 'bg-danger' : 'bg-fg-3'
  const openTitle = isCurrent ? 'Already shown' : undefined
  const isFromShown = !isNil(row.fromNumber)
  const labelText = isFromShown ? `${row.label} from V${String(row.fromNumber)}` : row.label

  const handleOpen = () => {
    if (!isCompleted) {
      return
    }

    props.onOpen(version.id)
  }

  const handleOpenKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Enter') {
      return
    }

    event.preventDefault()
    handleOpen()
  }

  const handlePreview = () => {
    if (isCompleted) {
      props.onPreview(version)
    }
  }

  return (
    <button
      type="button"
      data-version-open=""
      aria-label={`View ${row.label}`}
      title={openTitle}
      disabled={!isCompleted}
      onClick={handleOpen}
      onMouseEnter={handlePreview}
      onKeyDown={handleOpenKeyDown}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default',
        row.isChild && 'pl-4',
      )}
    >
      {row.isChild && (
        <span aria-hidden data-edit-connector className="shrink-0 text-xxs text-fg-3">
          └
        </span>
      )}
      {isCompleted && <EditStripThumb version={version} />}
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dotClass)} />
      <span className="@container flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-1">
          <span data-version-label title={labelText} className="truncate text-xs text-fg">
            {row.label}
          </span>
          {!isNil(row.fromNumber) && (
            <span
              data-version-from
              title={`From version ${String(row.fromNumber)}`}
              className={cn(
                'inline-flex shrink-0 items-center gap-0.5 text-xxs text-fg-3',
                isCompact && '@max-version-from:hidden',
              )}
            >
              <Link2 size={11} aria-hidden />V{row.fromNumber}
            </span>
          )}
        </span>
        <EditStripMeta version={version} />
      </span>
    </button>
  )
}
