'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { CompareOverlay } from '@/features/history/compare/CompareOverlay'
import { useHistoryCompare } from '@/features/history/compare/use-history-compare'
import type { HistoryItem } from '@/lib/feed/output-items'
import { MediaStage, type StageBackdrop } from '@/ui/MediaStage'

import { HistoryModalContent } from './HistoryModalContent'
import type { HistoryNav } from './use-history-nav'

interface HistoryModalMediaProps {
  item: HistoryItem
  nav: HistoryNav
  toolbar: ReactNode
  backdrop: StageBackdrop
  onCancel: () => void
}

/**
 * Viewer stage: media content plus the held compare overlay.
 */
export function HistoryModalMedia(props: HistoryModalMediaProps) {
  const { item, backdrop } = props
  const compare = useHistoryCompare(item)

  return (
    <MediaStage backdrop={backdrop} nav={props.nav} toolbar={props.toolbar}>
      <HistoryModalContent item={item} onCancel={props.onCancel} />
      {!isNil(compare.mode) && !isNil(compare.selection) && (
        <CompareOverlay
          recordId={item.recordId}
          mode={compare.mode}
          selection={compare.selection}
        />
      )}
    </MediaStage>
  )
}
