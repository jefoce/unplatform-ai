'use client'

import type { ReactNode, RefObject } from 'react'

import { DETAILS_MIN_WIDTH } from '@/core/constants'
import { GradeView } from '@/features/tools/grade/GradeView'
import type { HistoryItem } from '@/lib/feed/history-item'
import type { StageBackdrop } from '@/ui/MediaStage'

import { DetailsPanel } from '../details/DetailsPanel'
import { HistoryModalMedia } from './HistoryModalMedia'
import type { HistoryNav } from './use-history-nav'

interface HistoryModalBodyProps {
  item: HistoryItem
  nav: HistoryNav
  scopeRef: RefObject<HTMLDivElement | null>
  isGrading: boolean
  toolbar: ReactNode
  backdrop: StageBackdrop
  onCancel: () => void
}

/**
 * The two modes of the item viewer: media with its details, or media with Grade settings.
 */
export function HistoryModalBody(props: HistoryModalBodyProps) {
  const { item, nav, scopeRef, isGrading, toolbar, backdrop } = props

  if (isGrading) {
    return <GradeView backdrop={backdrop} />
  }

  return (
    <div ref={scopeRef} className="flex h-full min-h-0 flex-col gap-3 compact:flex-row">
      <div className="flex min-h-[50vh] min-w-0 flex-1 compact:min-h-0">
        <HistoryModalMedia
          key={item.id}
          item={item}
          nav={nav}
          toolbar={toolbar}
          backdrop={backdrop}
          onCancel={props.onCancel}
        />
      </div>
      <div
        className="group/card min-h-0 w-88 shrink-0 overflow-hidden"
        style={{ minWidth: DETAILS_MIN_WIDTH }}
      >
        <DetailsPanel item={item} topRightInset />
      </div>
    </div>
  )
}
