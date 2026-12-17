'use client'

import { isNil } from 'lodash-es'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { LazyVideo } from '@/features/player/LazyVideo'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import type { VideoGridItem } from '@/lib/feed/output-items'

import { CardVignette } from './CardVignette'
import { HistoryRowStatus } from './HistoryRowStatus'
import { RunBadge } from './RunBadge'
import { ToolRunOverlay } from './ToolRunOverlay'

interface FinishedRowMediaProps {
  item: VideoGridItem
  record: GenerationRecord
  src: string
  poster: string | undefined
  isCompleted: boolean
  shouldShowCard: boolean
  isSelecting: boolean
  selectedRun: ToolRunView | undefined
  run: ToolRunView | undefined
}

/**
 * Finished video media with its status overlay, card vignette and run badge.
 */
export function FinishedRowMedia(props: FinishedRowMediaProps) {
  const { item, record, src, poster, isCompleted, shouldShowCard, isSelecting } = props
  const { selectedRun, run } = props

  return (
    <>
      {isCompleted && (
        <LazyVideo
          id={item.id}
          src={src}
          poster={poster}
          fits={{ poster: 'cover', video: 'contain' }}
          interactive={!isSelecting}
          isSuspended={!isNil(selectedRun)}
          className="size-full"
        />
      )}
      {shouldShowCard && <CardVignette scope="media" />}
      {!isCompleted && <HistoryRowStatus record={record} />}
      <ToolRunOverlay isCompleted={isCompleted} run={selectedRun} />
      <RunBadge run={run} selectedRun={selectedRun} className="bottom-2 left-2" />
    </>
  )
}
