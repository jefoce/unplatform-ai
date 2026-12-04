'use client'

import { type MouseEvent, useRef } from 'react'
import { isNil } from 'lodash-es'

import { DETAILS_MIN_WIDTH } from '@/core/constants'
import { LazyVideo } from '@/features/player/LazyVideo'
import { useHistoryVersionStore, viewedVersionOf } from '@/features/shared/history-version-store'
import { historyDragPayload, type PointerDragPayload } from '@/features/shared/pointer-drag-payload'
import {
  activeToolRunsFor,
  selectedToolRunFor,
  useToolRunTick,
} from '@/features/tools/tool-run-status'
import { cn } from '@/lib/cn'
import { posterForWidth, selectionLabel, type VideoGridItem } from '@/lib/feed/output-items'
import { useMediaWidth } from '@/lib/use-media-width'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import { useEditStack } from '../details/use-edit-stack'
import { SelectionCheckbox } from '../selection/SelectionCheckbox'
import { CardVignette } from './CardVignette'
import { DETAILS_GUTTER, MEDIA_ASPECT_CSS } from './feed-layout'
import { HistoryRowActions } from './HistoryRowActions'
import { HistoryRowStatus } from './HistoryRowStatus'
import { rowVersionMedia } from './HistoryRowVersion'
import { RunBadge } from './RunBadge'
import { TILE_RADIUS } from './tile-radius'
import { ToolRunOverlay } from './ToolRunOverlay'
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

  useToolRunTick()

  const [run] = activeToolRunsFor(record.id)
  const selectedRun = selectedToolRunFor(record.id, viewed)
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
  let dragPayload: PointerDragPayload | null = null

  if (isCompleted) {
    dragPayload = historyDragPayload(item)
  }

  const drag = usePointerDrag({ payload: dragPayload, ghostSrc: media.poster })

  return (
    <div
      ref={mediaRef}
      data-row-media=""
      onClick={props.onSelect}
      onPointerDown={drag.onPointerDown}
      className={cn(
        'group/media @container relative shrink-0 cursor-default self-start overflow-hidden bg-surface select-none',
        TILE_RADIUS.list.video,
      )}
      style={{
        width: `${videoShare * 100}%`,
        maxWidth: `calc(100% - ${String(DETAILS_MIN_WIDTH)}px - ${String(DETAILS_GUTTER)}px)`,
        aspectRatio: MEDIA_ASPECT_CSS,
      }}
    >
      {item.canSelect && <SelectionCheckbox id={item.id} label={selectionLabel(item)} />}

      {isCompleted && (
        <LazyVideo
          id={item.id}
          src={media.src}
          poster={media.poster}
          posterFit="cover"
          videoFit="contain"
          interactive={!isSelecting}
          className="size-full"
        />
      )}
      {shouldShowCard && <CardVignette scope="media" />}
      {!isCompleted && <HistoryRowStatus record={record} />}
      <ToolRunOverlay isCompleted={isCompleted} run={selectedRun} />
      <RunBadge run={run} selectedRun={selectedRun} className="bottom-2 left-2" />

      {isSelected && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-0 z-20 border-2 border-fg',
            TILE_RADIUS.list.video,
          )}
        />
      )}

      {shouldShowCard && <HistoryRowActions item={item} />}
    </div>
  )
}
