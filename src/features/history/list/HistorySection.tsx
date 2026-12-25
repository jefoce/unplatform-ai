'use client'

import { type ReactNode, useEffect, useMemo } from 'react'

import { useGeneratorStore } from '@/features/generator/store/store'
import { GradePill } from '@/features/tools/GradePill'
import { ToolsPill } from '@/features/tools/ToolsPill'
import { useToolPlaceholderItems } from '@/features/tools/use-tool-placeholder-items'
import { ViewerUseButton } from '@/features/viewers/ViewerUseButton'
import { type HistoryItem, isVideoItem } from '@/lib/feed/history-item'
import { videoItem } from '@/lib/feed/video-item'

import { FeedSection } from './FeedSection'
import { HistoryToolbar } from './HistoryToolbar'
import { useHistoryFeed } from './use-history'
import { useStableItems } from './use-stable-items'
import { useHistoryViewStore } from './view-store'

/**
 * Video stage toolbar.
 * Tools sit next to the reference or start frame action.
 */
export function renderHistoryToolbar(item: HistoryItem): ReactNode {
  if (!isVideoItem(item)) {
    return null
  }

  return (
    <div className="flex items-center gap-2">
      <ToolsPill item={item} kind="video" />
      <GradePill item={item} />
      <ViewerUseButton target={{ kind: 'record', record: item.source }} />
    </div>
  )
}

/** Video feed: toolbar, list or grid, infinite scroll and grid details modal. */
export function HistorySection() {
  const {
    records,

    cloudActiveCount,
    isLoading,
    isValidating,
    hasMore,
    error,
    loadMore,
    retry,
  } = useHistoryFeed()

  const view = useHistoryViewStore((state) => {
    return state.view
  })

  const zoom = useHistoryViewStore((state) => {
    return state.zoom
  })

  const filters = useHistoryViewStore((state) => {
    return state.filters
  })

  const setActiveCount = useGeneratorStore((state) => {
    return state.setActiveCount
  })

  const loadedItems = useMemo(() => {
    return records.map(videoItem)
  }, [records])

  const placeholders = useToolPlaceholderItems({
    recordKind: 'video',
    loadedRecordIds: new Set(
      records.map((record) => {
        return record.id
      }),
    ),
    filters,
  })

  const items = useStableItems([...placeholders, ...loadedItems])

  useEffect(() => {
    setActiveCount(cloudActiveCount)
  }, [cloudActiveCount, setActiveCount])

  return (
    <FeedSection
      items={items}
      isLoading={isLoading}
      hasMore={hasMore}
      isLoadingMore={isValidating}
      error={error}
      onRetry={retry}
      loadMore={loadMore}
      view={view}
      zoom={zoom}
      filters={filters}
      toolbar={<HistoryToolbar />}
      emptyKind="video"
      hasList
      sectionId="history-section"
      padding={{ base: 'pb-14', selecting: 'pb-28' }}
      viewerToolbar={renderHistoryToolbar}
    />
  )
}
