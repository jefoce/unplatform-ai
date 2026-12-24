'use client'

import { type MouseEvent, useRef } from 'react'
import { isNil } from 'lodash-es'

import { DETAILS_MIN_WIDTH } from '@/core/constants'
import { useHistoryVersionStore, viewedVersionOf } from '@/features/shared/history-version-store'
import { useActiveToolRunFor, useSelectedToolRunFor } from '@/features/tools/tool-run-hooks'
import { cn } from '@/lib/cn'
import { selectionLabel, type VideoGridItem } from '@/lib/feed/history-item'
import { posterForWidth } from '@/lib/feed/record-media'
import { useMediaWidth } from '@/lib/use-media-width'

import { useEditStack } from '../details/use-edit-stack'
import { SelectionCheckbox } from '../selection/SelectionCheckbox'
import { DETAILS_GUTTER, MEDIA_ASPECT, MEDIA_ASPECT_CSS } from './feed-layout'
import { FinishedRowMedia } from './FinishedRowMedia'
import { HistoryRowActions } from './HistoryRowActions'
import { rowVersionMedia } from './HistoryRowVersion'
import { TILE_RADIUS } from './tile-radius'
import { ToolRunSourceStatus } from './ToolRunSourceStatus'
import { listVideoShare, useHistoryViewStore } from './view-store'

interface HistoryRowMediaProps {
  item: VideoGridItem
  isCompleted: boolean
  isSelected: boolean
  isSelecting: boolean
  onSelect: (event: MouseEvent<HTMLDivElement>) => void
}

/**
 * 16:9 media box left of the list row details.
 * Plays the viewed version when one is selected.
 */
export function HistoryRowMedia(props: HistoryRowMediaProps) {
  const { item, isCompleted, isSelected, isSelecting } = props
  const record = item.source

  const zoom = useHistoryViewStore((state) => {
    return state.zoom
  })

  const { stack } = useEditStack(record.id, !isNil(record.edits))

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const run = useActiveToolRunFor(record.id)
  const selectedRun = useSelectedToolRunFor(record.id, viewed)
  const viewedVersion = viewedVersionOf(stack, viewed)
  const videoShare = listVideoShare(zoom)
  const mediaRef = useRef<HTMLDivElement>(null)
  const mediaWidth = useMediaWidth(mediaRef)
  const devicePixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  const fallbackPoster = posterForWidth({ record, mediaWidth, devicePixelRatio })

  const media = rowVersionMedia({
    recordId: record.id,
    version: viewedVersion,
    fallbackSrc: item.mediaSrc,
    fallbackPoster,
  })

  const shouldShowCard = isCompleted && !isSelecting

  return (
    <div
      ref={mediaRef}
      data-row-media=""
      onClick={props.onSelect}
      className={cn(
        'group/media @container relative isolate shrink-0 cursor-default self-start overflow-hidden bg-surface',
        TILE_RADIUS.list.video,
      )}
      style={{
        width: `${videoShare * 100}%`,
        maxWidth: `calc(100% - ${String(DETAILS_MIN_WIDTH)}px - ${String(DETAILS_GUTTER)}px)`,
        aspectRatio: MEDIA_ASPECT_CSS,
      }}
    >
      {item.canSelect && <SelectionCheckbox id={item.id} label={selectionLabel(item)} />}

      {isNil(item.toolRunId) && (
        <FinishedRowMedia
          item={item}
          record={record}
          src={media.src}
          poster={media.poster}
          isCompleted={isCompleted}
          shouldShowCard={shouldShowCard}
          isSelecting={isSelecting}
          selectedRun={selectedRun}
          run={run}
        />
      )}

      {!isNil(item.toolRunId) && (
        <ToolRunSourceStatus
          item={item}
          toolRunId={item.toolRunId}
          radius={TILE_RADIUS.list.video}
        />
      )}

      {isSelected && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-0 z-20 border-2 border-fg',
            TILE_RADIUS.list.video,
          )}
        />
      )}

      {shouldShowCard && <HistoryRowActions item={item} height={mediaWidth / MEDIA_ASPECT} />}
    </div>
  )
}
