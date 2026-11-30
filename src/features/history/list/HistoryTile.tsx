'use client'

import { type CSSProperties, useEffect } from 'react'
import { isNil } from 'lodash-es'

import { CARD_COMPACT_HEIGHT, GRID_TILE_ASPECT } from '@/core/constants'
import type { PointerDragPayload } from '@/features/shared/pointer-drag-payload'
import { cn } from '@/lib/cn'
import {
  type HistoryItem,
  imageThumbForWidth,
  isVideoItem,
  posterForWidth,
  selectionLabel,
} from '@/lib/feed/output-items'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import { SelectionCheckbox } from '../selection/SelectionCheckbox'
import { useSelectionItem } from '../selection/use-selection-item'
import { canOpenItem } from './can-open'
import { HistoryTileChrome } from './HistoryTileChrome'
import { ImageTileMedia } from './ImageTileMedia'
import { TILE_RADIUS } from './tile-radius'
import { useTileActivation } from './use-tile-activation'
import { VideoTileMedia } from './VideoTileMedia'
import { rememberTileWidth, storedTileWidth, tileWidthKey, zoomToTileWidth } from './view-store'

type TileVariant = 'grid' | 'masonry'

interface HistoryTileProps {
  item: HistoryItem
  zoom: number
  onOpen: (item: HistoryItem, placeholderSrc: string) => void
  variant?: TileVariant
  mediaWidth: number
  tileHeight?: number
}

const BASE_CLASSES =
  'group/card @container relative overflow-hidden bg-surface outline-none select-none'

const SIZE_CLASSES = {
  grid: '',
  masonry: 'size-full',
} satisfies Record<TileVariant, string>

const tileCursorClass = (isCompleted: boolean, isSelecting: boolean): string => {
  if (isCompleted || isSelecting) {
    return 'cursor-pointer'
  }

  return 'cursor-default'
}

const tileLabel = (isVideo: boolean, isSelecting: boolean): string => {
  if (isSelecting) {
    return 'Toggle selection'
  }

  if (isVideo) {
    return 'Open video details'
  }

  return 'Open image details'
}

interface TilePosterParams {
  item: HistoryItem
  tileWidth: number
  devicePixelRatio: number
}

const tilePoster = (params: TilePosterParams): string => {
  const { item, tileWidth, devicePixelRatio } = params

  if (!isVideoItem(item)) {
    return imageThumbForWidth({ item, mediaWidth: tileWidth, devicePixelRatio })
  }

  return posterForWidth({ record: item.source, mediaWidth: tileWidth, devicePixelRatio }) ?? ''
}

interface RenderedWidthParams {
  mediaWidth: number
  zoom: number
  storedWidth: number | undefined
}

const renderedWidth = (params: RenderedWidthParams): number => {
  const { mediaWidth, zoom, storedWidth } = params

  if (mediaWidth > 0) {
    return mediaWidth
  }

  if (!isNil(storedWidth)) {
    return storedWidth
  }

  return zoomToTileWidth(zoom)
}

const gridTileStyle = (tileWidth: number): CSSProperties => {
  return {
    aspectRatio: GRID_TILE_ASPECT,
    contentVisibility: 'auto',
    containIntrinsicSize: `auto ${tileWidth}px`,
  }
}

const isCompactTile = (isMasonry: boolean, tileHeight: number | undefined): boolean => {
  return isMasonry && !isNil(tileHeight) && tileHeight < CARD_COMPACT_HEIGHT
}

const compactAttrOf = (isCompact: boolean): string | undefined => {
  const attr = isCompact ? 'true' : undefined

  return attr
}

interface TileWidthParams {
  item: HistoryItem
  variant: TileVariant
  mediaWidth: number
  zoom: number
}

/**
 * Measured tile width, reusing the last stored width before the container measures.
 */
function useTileWidth(params: TileWidthParams): number {
  const { item, variant, mediaWidth, zoom } = params
  const widthKey = tileWidthKey(item.recordKind, variant)

  useEffect(() => {
    rememberTileWidth(widthKey, mediaWidth)
  }, [mediaWidth, widthKey])

  return renderedWidth({ mediaWidth, zoom, storedWidth: storedTileWidth(widthKey) })
}

function historyDragPayload(item: HistoryItem): PointerDragPayload {
  if (isVideoItem(item)) {
    return { kind: 'record', record: item.source }
  }

  return { kind: 'output', recordId: item.recordId, outputId: item.id }
}

interface HistoryDragParams {
  item: HistoryItem
  poster: string | undefined
}

/**
 * Pointer drag handler for a finished tile, undefined for a pending one.
 */
function useHistoryDrag(params: HistoryDragParams) {
  const { item, poster } = params
  let payload: PointerDragPayload | null = null

  if (item.status === 'completed') {
    payload = historyDragPayload(item)
  }

  const drag = usePointerDrag({ payload, ghostSrc: poster })

  if (isNil(payload)) {
    return
  }

  return drag.onPointerDown
}

/**
 * Grid tile: images use one item per output, video keeps one per record.
 */
export function HistoryTile(props: HistoryTileProps) {
  const { item, variant = 'grid' } = props
  const isVideo = isVideoItem(item)
  const isCompleted = item.status === 'completed'
  const isMasonry = variant === 'masonry'
  const { zoom, tileHeight } = props
  const isCompact = isCompactTile(isMasonry, tileHeight)
  const compactAttr = compactAttrOf(isCompact)

  const radius = TILE_RADIUS[variant][item.recordKind]
  const measuredWidth = useTileWidth({ item, variant, mediaWidth: props.mediaWidth, zoom })
  const devicePixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  const poster = tilePoster({ item, tileWidth: measuredWidth, devicePixelRatio })

  const { selected: isSelected, selecting: isSelecting, select } = useSelectionItem(item.id)
  const isDisabled = !item.canSelect && !canOpenItem(item)
  const handlePointerDown = useHistoryDrag({ item, poster })

  const { handleClick, handleKeyDown } = useTileActivation({
    item,
    isSelecting,
    canSelect: item.canSelect,
    isDisabled,
    select,
    onOpen: props.onOpen,
    placeholderSrc: poster,
  })

  const selectLabel = tileLabel(isVideo, isSelecting)
  const cursorClass = tileCursorClass(isCompleted, isSelecting)
  const tabIndex = isDisabled ? -1 : 0

  let tileStyle: CSSProperties | undefined

  if (!isMasonry) {
    tileStyle = gridTileStyle(measuredWidth)
  }

  return (
    <div
      role="button"
      tabIndex={tabIndex}
      data-demo-record={item.recordId}
      aria-disabled={isDisabled}
      aria-label={selectLabel}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      className={cn(BASE_CLASSES, cursorClass, radius, SIZE_CLASSES[variant])}
      style={tileStyle}
      data-compact={compactAttr}
      data-landmark="history-tile"
    >
      {item.canSelect && (
        <SelectionCheckbox id={item.id} label={selectionLabel(item)} isCompact={isCompact} />
      )}

      {isVideo && (
        <VideoTileMedia
          item={item}
          poster={poster}
          isCompleted={isCompleted}
          isMasonry={isMasonry}
          radius={radius}
        />
      )}
      {!isVideo && (
        <ImageTileMedia item={item} thumbSrc={poster} isCompleted={isCompleted} radius={radius} />
      )}

      <HistoryTileChrome
        item={item}
        isCompleted={isCompleted}
        isSelecting={isSelecting}
        isCompact={isCompact}
        tileHeight={tileHeight}
      />

      {isSelected && (
        <span
          aria-hidden
          className={cn('pointer-events-none absolute inset-0 z-20 border-2 border-white', radius)}
        />
      )}
    </div>
  )
}
