'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { PricingInfo } from '@/core/pricing/types'
import { TERMINAL_STATUSES } from '@/core/types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import {
  activeToolRunFor,
  selectedToolRunFor,
  useToolRunTick,
} from '@/features/tools/tool-run-status'
import { useModelEntry } from '@/lib/api/catalog'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import type { CardAction } from '../actions/card-action'
import { HOVER_REVEAL_CLASSES } from '../actions/card-action-styles'
import { fitCompactActions } from '../actions/card-actions-fit'
import { CardActions } from '../actions/CardActions'
import { FavoriteBadge } from '../actions/FavoriteBadge'
import { favoriteImageItem } from '../actions/image-actions'
import { imageCardActions } from '../actions/image-card-actions'
import { MoreMenu } from '../actions/MoreMenu'
import { toggleFavoriteId } from '../actions/record-actions'
import { videoCardActions } from '../actions/video-card-actions'
import { CardVignette } from './CardVignette'
import { EditBadge } from './EditBadge'
import { RunBadge } from './RunBadge'
import { ToolRunOverlay } from './ToolRunOverlay'

const isTerminal = (item: HistoryItem, isCompleted: boolean): boolean => {
  if (isCompleted) {
    return true
  }

  if (isVideoItem(item)) {
    return isOneOf(TERMINAL_STATUSES, item.status)
  }

  return item.status !== 'submitting' && item.status !== 'saving'
}

interface TileActionParams {
  item: HistoryItem
  isTerminalItem: boolean
  pricing: PricingInfo | null
}

function actionList(params: TileActionParams): CardAction[] {
  const { item, isTerminalItem, pricing } = params

  if (!isTerminalItem) {
    return []
  }

  if (isVideoItem(item)) {
    return videoCardActions(item, { pricing })
  }

  return imageCardActions(item, pricing)
}

interface HistoryTileChromeProps {
  item: HistoryItem
  isCompleted: boolean
  isSelecting: boolean
  isCompact: boolean
  tileHeight?: number
}

/** Vignette, favorite badge and hover actions shared by image and video tiles. */
export function HistoryTileChrome(props: HistoryTileChromeProps) {
  const { item, isCompleted, isSelecting, isCompact, tileHeight } = props

  useToolRunTick()

  const entry = useModelEntry(item.source.input.presetId)

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  if (isSelecting) {
    return null
  }

  const run = activeToolRunFor(item.recordId)
  const selectedRun = selectedToolRunFor(item.recordId, viewed)
  const isTerminalItem = isTerminal(item, isCompleted)
  const actions = actionList({ item, isTerminalItem, pricing: entry?.pricing ?? null })
  let shownActions = actions

  if (isCompact && !isNil(tileHeight)) {
    shownActions = fitCompactActions({ actions, height: tileHeight })
  }

  const handleFavorite = () => {
    if (isVideoItem(item)) {
      void toggleFavoriteId(item.id, item.favorite)

      return
    }

    void favoriteImageItem(item)
  }

  return (
    <>
      {isCompleted && <CardVignette scope="card" />}
      <EditBadge count={item.versionCount} />
      <ToolRunOverlay isCompleted={isCompleted} run={selectedRun} />
      <RunBadge run={run} selectedRun={selectedRun} className="bottom-2 left-2" />
      {isCompleted && item.favorite && (
        <FavoriteBadge isFavorite onToggle={handleFavorite} isCompact={isCompact} />
      )}
      {isTerminalItem && (
        <CardActions
          actions={shownActions}
          menu={<MoreMenu item={item} className={HOVER_REVEAL_CLASSES} isCompact={isCompact} />}
          className="top-3 z-20"
          isCompact={isCompact}
        />
      )}
    </>
  )
}
