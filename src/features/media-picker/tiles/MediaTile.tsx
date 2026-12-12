'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'

import type { MediaDragPayload } from '@/core/media/drag-payload'
import { canCarryAlpha } from '@/core/media/media-kinds'
import type { UploadItem } from '@/core/schemas/upload-item'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import { MediaTileAudio } from './MediaTileAudio'
import { MediaTileBadges } from './MediaTileBadges'
import { MediaTileControls } from './MediaTileControls'
import { MediaTilePreview } from './MediaTilePreview'
import { PICKER_TILE_CLASSES, SELECTED_TILE_CLASSES } from './tile-classes'

export interface MediaTileProps {
  item: UploadItem
  mediaRef: string
  selected?: boolean
  selectionNumber?: number
  disabled?: boolean
  disabledReason?: string
  missing?: boolean
  onDelete?: () => void
  onSelect: () => void
  onPreview?: () => void
}

function reasonElement(text: string | undefined, reasonId: string) {
  if (isNil(text)) {
    return null
  }

  return (
    <span id={reasonId} className="sr-only">
      {text}
    </span>
  )
}

/** Square media tile with selection, source and missing states. */
export function MediaTile(props: MediaTileProps) {
  const {
    item,
    mediaRef,
    selected: isSelected,
    selectionNumber,
    disabled: isDisabled,
    disabledReason,
    missing: isMissing,
  } = props

  const isBlocked = isMissing === true || isDisabled === true
  const reason = isMissing === true ? 'File is missing' : disabledReason
  const reasonId = useId()
  const hasReason = !isNil(reason)
  const tabIndexValue = hasReason ? 0 : undefined
  const describedById = hasReason ? reasonId : undefined
  const isAudio = item.kind === 'audio'
  const thumbSrc = thumbUrl({ ref: mediaRef })
  const mediaSrc = mediaUrl(mediaRef, item.mime)

  const dragPayload: MediaDragPayload = { kind: 'upload', uploadId: item.id }
  const drag = usePointerDrag({ payload: dragPayload, ghostSrc: thumbSrc })

  return (
    <Tooltip content={reason}>
      <span tabIndex={tabIndexValue} aria-describedby={describedById} className="block">
        <div
          onPointerDown={drag.onPointerDown}
          data-upload-id={item.id}
          data-picker-tile
          className={cn(
            PICKER_TILE_CLASSES,
            isMissing === true && 'bg-danger/10',
            isDisabled === true && 'opacity-40',
            isSelected === true && SELECTED_TILE_CLASSES,
          )}
        >
          <MediaTilePreview
            kind={item.kind}
            thumbSrc={thumbSrc}
            hasAlpha={canCarryAlpha(item.originalName)}
            durationSec={item.durationSec}
          />

          {isAudio && (
            <MediaTileAudio item={item} audioSrc={mediaSrc} isMissing={isMissing === true} />
          )}

          <MediaTileControls
            label={item.originalName}
            isBlocked={isBlocked}
            isSelected={isSelected === true}
            isMissing={isMissing === true}
            descriptionId={describedById}
            onSelect={props.onSelect}
            onPreview={props.onPreview}
            onDelete={props.onDelete}
          />

          <MediaTileBadges
            isMissing={isMissing === true}
            isLink={item.source === 'link'}
            isSelected={isSelected === true}
            selectionNumber={selectionNumber}
          />

          {reasonElement(reason, reasonId)}
        </div>
      </span>
    </Tooltip>
  )
}
