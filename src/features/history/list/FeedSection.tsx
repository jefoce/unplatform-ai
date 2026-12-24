'use client'

import { type ReactNode, useMemo } from 'react'
import { forEach, isNil } from 'lodash-es'

import { IMAGE_ISLAND_TOP_PX } from '@/core/constants'
import type { RecordKind } from '@/core/feed/grid-item'
import { isAttachedImage } from '@/core/schemas/image-record'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { IMAGE_FEED_TOP_PADDING, SHELL_FRAME } from '@/features/shared/layout'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { useWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { cn } from '@/lib/cn'
import { type HistoryItem, isVideoItem } from '@/lib/feed/history-item'
import { useScrollSentinel } from '@/lib/use-scroll-sentinel'

import { SelectionBar } from '../selection/SelectionBar'
import { attachedVersionIdOf, canOpenItem, openableViewOrder } from './can-open'
import { FeedScrollContext, useFeedScrolled } from './feed-scroll'
import { FeedContent } from './FeedContent'
import { HistoryModal } from './HistoryModal'
import { isSavedItem } from './saved-items'
import { useFeedSelection } from './use-feed-selection'
import { useOpenRecordAtVersion } from './use-open-record-at-version'
import { useScrollRestore } from './use-scroll-restore'
import type { HistoryView } from './view-store'

interface FeedPadding {
  base: string
  selecting: string
}

interface FeedSectionProps {
  items: HistoryItem[]
  isLoading: boolean
  hasMore: boolean
  isLoadingMore: boolean
  error: unknown
  loadMore: () => void
  onRetry: () => void
  view: HistoryView
  zoom: number
  filters: object
  toolbar: ReactNode
  emptyKind: RecordKind
  promptBar?: ReactNode
  isSavedOnly?: boolean
  hasList?: boolean
  sectionId?: string
  padding: FeedPadding
  viewerToolbar?: (item: HistoryItem) => ReactNode

  /** `overlay` floats the toolbar over a full-window scroll area. */
  toolbarPlacement?: 'flow' | 'overlay'
}

interface ToolbarSlotParams {
  placement: 'flow' | 'overlay'
  toolbar: ReactNode
}

const SECTION_CLASSES = 'relative flex h-full min-h-0 flex-col overflow-hidden'

/** Toolbar in the flow, or floating over the scroll area in its shell frame. */
function toolbarSlot(params: ToolbarSlotParams): ReactNode {
  const { placement, toolbar } = params

  if (placement === 'flow') {
    return toolbar
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30">
      <div
        className={SHELL_FRAME}
        style={{ paddingTop: IMAGE_ISLAND_TOP_PX }}
        data-landmark="island-frame"
      >
        {toolbar}
      </div>
    </div>
  )
}

/** Scroll area classes for the flow and overlay toolbar placements. */
function scrollClasses(isOverlay: boolean, paddingClass: string): string {
  const placement = isOverlay
    ? 'absolute inset-0 overflow-y-auto px-1'
    : 'min-h-0 flex-1 overflow-y-auto px-4'

  return cn(placement, paddingClass)
}

interface FeedScrollStyle {
  paddingTop: number
}

/** Inline top padding for the overlay feed, undefined in the flow layout. */
function scrollStyle(isOverlay: boolean): FeedScrollStyle | undefined {
  if (!isOverlay) {
    return undefined
  }

  return { paddingTop: IMAGE_FEED_TOP_PADDING }
}

/** Saved-only items for the image feed, every item for video. */
function feedItems(items: HistoryItem[], isSavedOnly: boolean): HistoryItem[] {
  if (!isSavedOnly) {
    return items
  }

  return items.filter(isSavedItem)
}

/**
 * Opens the record viewer when the tile can open.
 */
function openFeedItem(item: HistoryItem, placeholderSrc: string): void {
  if (!canOpenItem(item)) {
    return
  }

  if (!isVideoItem(item) && !isNil(item.maskRun)) {
    applyOpenRecordAtVersion({
      recordId: item.recordId,
      versionId: item.maskRun.id,
      kind: 'image',
      selectedId: item.id,
    })

    return
  }

  if (!isVideoItem(item) && isAttachedImage(item.source)) {
    const attached = item.source.attachedTo

    if (isNil(attached)) {
      return
    }

    const versionId = attachedVersionIdOf(item)

    if (isNil(versionId)) {
      return
    }

    applyOpenRecordAtVersion({
      recordId: attached.recordId,
      versionId,
      kind: 'image',
      selectedId: item.id,
    })

    return
  }

  useHistoryViewerStore.getState().openRecord({
    id: item.id,
    kind: item.recordKind,
    placeholderSrc,
  })
}

/**
 * True when the viewer selection belongs to this feed
 * or no feed has claimed it yet.
 */
function ownsViewer(selectedKind: RecordKind | null, feedKind: RecordKind): boolean {
  return isNil(selectedKind) || selectedKind === feedKind
}

/**
 * Indexes each tile by its own id and by its record id.
 */
function indexFeedItems(items: HistoryItem[]): Map<string, HistoryItem> {
  const index = new Map<string, HistoryItem>()

  forEach(items, (item) => {
    if (!index.has(item.id)) {
      index.set(item.id, item)
    }

    if (!index.has(item.recordId)) {
      index.set(item.recordId, item)
    }
  })

  return index
}

/**
 * Resolves a viewer selection to its tile, when the feed owns it.
 */
function selectedFeedItem(
  itemsById: Map<string, HistoryItem>,
  selectedId: string | null,
): HistoryItem | undefined {
  if (isNil(selectedId)) {
    return undefined
  }

  return itemsById.get(selectedId)
}

/**
 * One history feed shell for the video and image workspaces.
 */
export function FeedSection(props: FeedSectionProps) {
  const { items, view, zoom, filters, hasMore, loadMore, isSavedOnly = false } = props
  const isOverlay = props.toolbarPlacement === 'overlay'
  const placement = isOverlay ? 'overlay' : 'flow'
  const tab = useWorkspaceTab()
  const isActiveFeed = tab === props.emptyKind

  const isSelecting = useFeedSelection({
    items,
    isActive: isActiveFeed,
    view,
    filters,
  })

  const selectedId = useHistoryViewerStore((state) => {
    return state.selectedId
  })

  const isViewerOpen = !isNil(selectedId)
  const sentinel = useScrollSentinel(hasMore, loadMore)
  const { scrollRef, handleScroll } = useScrollRestore(isViewerOpen)
  const isScrolled = useFeedScrolled(scrollRef, isOverlay)

  const viewItems = useMemo(() => {
    return feedItems(items, isSavedOnly)
  }, [items, isSavedOnly])

  // A tool request carries only the record id, so it resolves to that record's first tile.
  const itemsById = useMemo(() => {
    return indexFeedItems(viewItems)
  }, [viewItems])

  const selected = selectedFeedItem(itemsById, selectedId)

  const viewOrder = useMemo(() => {
    return openableViewOrder(viewItems)
  }, [viewItems])

  const selectedKind = useHistoryViewerStore((state) => {
    return state.selectedKind
  })

  const isViewerOwner = ownsViewer(selectedKind, props.emptyKind)

  useOpenRecordAtVersion()

  const paddingClass = isSelecting ? props.padding.selecting : props.padding.base

  return (
    <section id={props.sectionId} className={SECTION_CLASSES} data-landmark="feed-section">
      <FeedScrollContext.Provider value={isScrolled}>
        {toolbarSlot({ placement, toolbar: props.toolbar })}
      </FeedScrollContext.Provider>
      <div
        ref={scrollRef}
        className={scrollClasses(isOverlay, paddingClass)}
        style={scrollStyle(isOverlay)}
        onScroll={handleScroll}
        data-landmark="feed-scroll"
      >
        <FeedContent
          items={items}
          isLoading={props.isLoading}
          error={props.error}
          view={view}
          zoom={zoom}
          emptyKind={props.emptyKind}
          hasList={props.hasList === true}
          onOpen={openFeedItem}
          onRetry={props.onRetry}
          onNearEnd={loadMore}
        />
        {hasMore && view !== 'masonry' && <div ref={sentinel} className="h-8" />}
      </div>
      {!isNil(props.promptBar) && !isSelecting && (
        <div className="absolute inset-x-0 bottom-3 z-40 flex justify-center">
          {props.promptBar}
        </div>
      )}
      <SelectionBar items={items} isFeedActive={isActiveFeed} />
      {isViewerOwner && (
        <HistoryModal
          item={selected ?? null}
          viewOrder={viewOrder}
          hasMore={hasMore}
          isLoadingMore={props.isLoadingMore}
          onLoadMore={loadMore}
          toolbar={props.viewerToolbar}
        />
      )}
    </section>
  )
}
