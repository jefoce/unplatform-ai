'use client'

import { type ReactNode, useId } from 'react'
import { isNil } from 'lodash-es'
import { Film, Image as ImageIcon, Play } from 'lucide-react'

import type { FolderFile } from '@/core/api/folders'
import type { MediaDragPayload } from '@/core/media/drag-payload'
import { canCarryAlpha } from '@/core/media/media-kinds'
import { cn } from '@/lib/cn'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { RetryImage } from '@/ui/RetryImage'
import { Spinner } from '@/ui/Spinner'
import { Tooltip } from '@/ui/Tooltip'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import { AudioTileBody } from '../tiles/AudioTileBody'
import { MediaTileBadges } from '../tiles/MediaTileBadges'
import { MediaTileControls } from '../tiles/MediaTileControls'
import { PICKER_TILE_CLASSES, SELECTED_TILE_CLASSES } from '../tiles/tile-classes'

interface FolderFileTileProps {
  folderId: string
  file: FolderFile
  src: string
  audioSrc: string
  isBroken: boolean
  isSelected: boolean
  selectionNumber?: number
  isBusy: boolean
  disabledReason?: string
  onSelect: (rel: string) => void
  onExpand: (file: FolderFile) => void
  onBroken: (src: string) => void
}

interface FolderFileBodyParams {
  file: FolderFile
  src: string
  audioSrc: string
  isBroken: boolean
  hasSelectionBadge: boolean
}

/**
 * Thumbnail, audio wave or broken icon for a folder file.
 */
function folderFileBody(params: FolderFileBodyParams): ReactNode {
  const { file, src, audioSrc, isBroken, hasSelectionBadge } = params
  const filenamePadding = hasSelectionBadge ? 'pr-2 pl-8' : 'px-2'

  if (file.kind === 'audio') {
    return (
      <>
        <span className="pointer-events-none absolute inset-0 bg-surface-2" />
        <AudioTileBody name={file.name} src={audioSrc} isBadgeOffset />
      </>
    )
  }

  const BrokenIcon = file.kind === 'video' ? Film : ImageIcon

  if (isBroken) {
    return (
      <span className="flex size-full items-center justify-center bg-surface-2 text-fg-2">
        <BrokenIcon size={24} aria-hidden />
      </span>
    )
  }

  const hasAlpha = canCarryAlpha(file.name)

  let preview = (
    <RetryImage
      src={src}
      loading="lazy"
      alt=""
      kind={file.kind}
      placeholder={
        <span className="flex size-full items-center justify-center bg-surface-2 text-fg-2">
          <BrokenIcon size={24} aria-hidden />
        </span>
      }
      className={cn(
        'pointer-events-none absolute inset-0 size-full rounded-[inherit] object-cover',
        !hasAlpha && 'bg-vignette-mid',
      )}
    />
  )

  if (hasAlpha) {
    preview = (
      <AlphaChecker className="pointer-events-none absolute inset-0 rounded-[inherit]">
        {preview}
      </AlphaChecker>
    )
  }

  return (
    <>
      {preview}
      {file.kind === 'video' && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-vignette-soft">
          <Play className="size-7 fill-current" aria-hidden />
        </span>
      )}
      <span
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 truncate bg-vignette-mid py-1 text-xs',
          filenamePadding,
        )}
      >
        {file.name}
      </span>
    </>
  )
}

/**
 * File tile in the read-only folder grid.
 */
export function FolderFileTile(props: FolderFileTileProps) {
  const {
    folderId,
    file,
    src,
    audioSrc,
    isBroken,
    isSelected,
    selectionNumber,
    isBusy,
    disabledReason,
  } = props

  const isDisabled = !isNil(disabledReason)
  const isBlocked = isDisabled || isBusy
  const hasSelectionBadge = isSelected && !isNil(selectionNumber)
  const reasonId = useId()
  const hasReason = isDisabled && !isNil(disabledReason)
  const tabIndexValue = hasReason ? 0 : undefined
  const describedById = hasReason ? reasonId : undefined
  const dragPayload: MediaDragPayload = { kind: 'folder', folderId, relPath: file.rel }
  const drag = usePointerDrag({ payload: dragPayload, ghostSrc: src })

  const handleSelect = () => {
    props.onSelect(file.rel)
  }

  const handlePreview = () => {
    props.onExpand(file)
  }

  return (
    <Tooltip content={disabledReason}>
      <span tabIndex={tabIndexValue} aria-describedby={describedById} className="block">
        <div
          title={file.name}
          onPointerDown={drag.onPointerDown}
          data-picker-tile
          className={cn(
            PICKER_TILE_CLASSES,
            'text-left',
            isSelected && SELECTED_TILE_CLASSES,
            isDisabled && 'opacity-40',
          )}
        >
          {folderFileBody({ file, src, audioSrc, isBroken, hasSelectionBadge })}

          <MediaTileControls
            label={file.name}
            selectLabel={`Select ${file.name}`}
            isBlocked={isBlocked}
            isSelected={isSelected}
            isMissing={false}
            descriptionId={describedById}
            onSelect={handleSelect}
            onPreview={handlePreview}
          />

          <MediaTileBadges
            isMissing={false}
            isLink
            isSelected={isSelected}
            selectionNumber={selectionNumber}
          />

          {hasReason && (
            <span id={reasonId} className="sr-only">
              {disabledReason}
            </span>
          )}

          {isBusy && (
            <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-vignette-mid">
              <Spinner />
            </span>
          )}
        </div>
      </span>
    </Tooltip>
  )
}
