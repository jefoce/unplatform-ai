'use client'

import type { MouseEvent } from 'react'

import { cn } from '@/lib/cn'
import { selectionLabel, type VideoGridItem } from '@/lib/feed/output-items'

import { SelectionCheckbox } from '../selection/SelectionCheckbox'
import { MEDIA_ASPECT_CSS } from './feed-layout'
import { TILE_RADIUS } from './tile-radius'
import { ToolRunPlaceholderMedia } from './ToolRunPlaceholderMedia'

interface HistoryRowPlaceholderMediaProps {
  item: VideoGridItem
  toolRunId: string
  onSelect: (event: MouseEvent<HTMLDivElement>) => void
}

/**
 * List media for a tool run that has no record yet.
 */
export function HistoryRowPlaceholderMedia(props: HistoryRowPlaceholderMediaProps) {
  const { item, toolRunId } = props

  return (
    <div
      data-row-media=""
      onClick={props.onSelect}
      className={cn(
        'group/media @container relative shrink-0 cursor-default self-start overflow-hidden bg-surface',
        TILE_RADIUS.list.video,
      )}
      style={{ width: '100%', maxWidth: '100%', aspectRatio: MEDIA_ASPECT_CSS }}
    >
      {item.canSelect && <SelectionCheckbox id={item.id} label={selectionLabel(item)} />}
      <ToolRunPlaceholderMedia item={item} toolRunId={toolRunId} radius={TILE_RADIUS.list.video} />
    </div>
  )
}
