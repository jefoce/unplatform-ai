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
  onPreview: (version: EditVersion | null) => void
}

/**
 * Version row content that previews the version on hover and opens it on pick.
 */
export function EditStripOpenButton(props: EditStripOpenButtonProps) {
  const { row } = props
  const { version } = row
  const isCompleted = version.status === 'completed'
  const isFailed = version.status === 'failed'
  const dotClass = isFailed ? 'bg-danger' : 'bg-fg-3'
  let sizeText = ''

  if (version.width > 0 && version.height > 0) {
    sizeText = `${version.width}×${version.height}`
  }

  let durationText = ''

  if (!isNil(version.durationSec)) {
    durationText = `${formatSecondsShort(version.durationSec).slice(0, -1)} s`
  }

  const separator = sizeText === '' ? '' : ' · '

  const handleOpen = () => {
    if (!isCompleted) {
      return
    }

    props.onOpen(version)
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

  const handlePreviewEnd = () => {
    props.onPreview(null)
  }

  return (
    <button
      type="button"
      data-version-open=""
      aria-label={`View ${row.label}`}
      disabled={!isCompleted}
      onClick={handleOpen}
      onMouseEnter={handlePreview}
      onMouseLeave={handlePreviewEnd}
      onKeyDown={handleOpenKeyDown}
      className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
    >
      {isCompleted && <EditStripThumb version={version} />}
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dotClass)} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-1">
          <span className="truncate text-xs text-fg">{row.label}</span>
          {!isNil(row.fromNumber) && (
            <span className="shrink-0 text-xxs text-fg-3">from V{row.fromNumber}</span>
          )}
        </span>
        <span data-version-size className="block truncate text-xxs text-fg-3 tabular-nums">
          {sizeText}
          {!isNil(version.durationSec) && (
            <span data-version-duration>
              {separator}
              {durationText}
            </span>
          )}
        </span>
      </span>
    </button>
  )
}
