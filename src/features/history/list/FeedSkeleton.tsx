import type { RecordKind } from '@/core/feed/grid-item'

import { SkeletonGrid } from './SkeletonGrid'
import { SkeletonList } from './SkeletonList'
import { SkeletonMasonry } from './SkeletonMasonry'
import type { HistoryView } from './view-store'

interface FeedSkeletonProps {
  view: HistoryView
  zoom: number
  kind: RecordKind
}

/**
 * First-load placeholders built with the real feed layout.
 */
export function FeedSkeleton(props: FeedSkeletonProps) {
  const { view, zoom, kind } = props

  if (view === 'list') {
    return <SkeletonList zoom={zoom} kind={kind} />
  }

  if (view === 'grid') {
    return <SkeletonGrid zoom={zoom} kind={kind} />
  }

  return <SkeletonMasonry zoom={zoom} kind={kind} />
}
