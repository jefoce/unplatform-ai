'use client'

import { useModelEntry } from '@/lib/api/catalog'
import type { VideoGridItem } from '@/lib/feed/output-items'

import { HOVER_REVEAL_CLASSES } from '../actions/card-action-styles'
import { fitCompactActions, isCompactCardHeight } from '../actions/card-actions-fit'
import { CardActions } from '../actions/CardActions'
import { MoreMenu } from '../actions/MoreMenu'
import { videoCardActions } from '../actions/video-card-actions'

interface HistoryRowActionsProps {
  item: VideoGridItem

  /** Rendered media height, 0 before the row measures. */
  height: number
}

/** Pinned heart, download and record menu for one list row, compact on a short row. */
export function HistoryRowActions(props: HistoryRowActionsProps) {
  const { item, height } = props
  const entry = useModelEntry(item.source.input.presetId)
  const isCompact = isCompactCardHeight(height)
  let actions = videoCardActions(item, { isPinHeart: true, pricing: entry?.pricing ?? null })

  if (isCompact) {
    actions = fitCompactActions({ actions, height })
  }

  return (
    <CardActions
      actions={actions}
      menu={<MoreMenu item={item} className={HOVER_REVEAL_CLASSES} isCompact={isCompact} />}
      className="top-3 z-20"
      isCompact={isCompact}
    />
  )
}
