'use client'

import { isNil } from 'lodash-es'
import type { CSSProperties } from 'react'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { selectedToolRunFor, useToolRunTick } from '@/features/tools/tool-run-status'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { ImageTileMedia } from './ImageTileMedia'
import { MaskRunSourceStatus } from './MaskRunSourceStatus'
import { ToolRunSourceStatus } from './ToolRunSourceStatus'
import { VideoTileMedia } from './VideoTileMedia'

const HIDDEN_MEDIA_STYLE: CSSProperties = { visibility: 'hidden' }

interface HistoryTileMediaProps {
  item: HistoryItem
  poster: string
  isCompleted: boolean
  isMasonry: boolean
  radius: string
}

/**
 * Tile media with the run row selection hiding it behind the run overlay.
 */
export function HistoryTileMedia(props: HistoryTileMediaProps) {
  const { item, poster, isCompleted, isMasonry, radius } = props

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  useToolRunTick()

  if (!isNil(item.toolRunId)) {
    return <ToolRunSourceStatus item={item} toolRunId={item.toolRunId} radius={radius} />
  }

  if (!isVideoItem(item) && !isNil(item.maskRun)) {
    return <MaskRunSourceStatus item={item} poster={poster} radius={radius} />
  }

  const selectedRun = selectedToolRunFor(item.recordId, viewed)
  const isRunSelected = !isNil(selectedRun)
  const mediaStyle = isRunSelected ? HIDDEN_MEDIA_STYLE : undefined

  return (
    <div data-run-hidden={isRunSelected} className="contents" style={mediaStyle}>
      {isVideoItem(item) && (
        <VideoTileMedia
          item={item}
          poster={poster}
          isCompleted={isCompleted}
          isMasonry={isMasonry}
          radius={radius}
          isSuspended={isRunSelected}
        />
      )}
      {!isVideoItem(item) && (
        <ImageTileMedia item={item} thumbSrc={poster} isCompleted={isCompleted} radius={radius} />
      )}
    </div>
  )
}
