'use client'

import { isNil } from 'lodash-es'
import type { KeyboardEvent } from 'react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { formatSecondsShort } from '@/lib/format'

import { EditStripThumb } from './EditStripThumb'

interface EditStripOpenButtonProps {
  row: EditTreeRow
  onOpen: (version: EditVersion) => void
}

/**
 * Version row content that opens the version in the viewer.
 */
export function EditStripOpenButton(props: EditStripOpenButtonProps) {
  const { row } = props
  const { version } = row
  const isCompleted = version.status === 'completed'
  const isFailed = version.status === 'failed'
  const dotClass = isFailed ? 'bg-danger' : 'bg-fg-3'

  const handleOpen = () => {
    props.onOpen(version)
  }

  const handleOpenKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Enter') {
      return
    }

    event.preventDefault()
    handleOpen()
  }

  return (
    <button
      type="button"
      data-version-open=""
      aria-label={`View ${row.label}`}
      disabled={!isCompleted}
      onClick={handleOpen}
      onKeyDown={handleOpenKeyDown}
      className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
    >
      {isCompleted && <EditStripThumb version={version} />}
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dotClass)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-fg">{row.label}</span>
        {!isNil(row.fromNumber) && (
          <span className="block text-xxs text-fg-3">from V{row.fromNumber}</span>
        )}
        {version.width > 0 && version.height > 0 && (
          <span data-version-size className="block text-xxs text-fg-3">
            {version.width} × {version.height}
          </span>
        )}
        {!isNil(version.durationSec) && (
          <span data-version-duration className="block text-xxs text-fg-3">
            {formatSecondsShort(version.durationSec)}
          </span>
        )}
      </span>
    </button>
  )
}
