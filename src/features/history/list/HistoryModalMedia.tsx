'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { CompareOverlay } from '@/features/history/compare/CompareOverlay'
import { useHistoryCompare } from '@/features/history/compare/use-history-compare'
import { useEditStack } from '@/features/history/details/use-edit-stack'
import { useHistoryVersionStore, viewedVersionOf } from '@/features/shared/history-version-store'
import type { HistoryItem } from '@/lib/feed/output-items'
import { MediaStage, type StageBackdrop } from '@/ui/MediaStage'

import { HistoryModalContent } from './HistoryModalContent'
import { HistoryModalVersion } from './HistoryModalVersion'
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
  const { stack } = useEditStack(item.recordId)

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const version = viewedVersionOf(stack, viewed)

  return (
    <MediaStage backdrop={backdrop} nav={props.nav} toolbar={props.toolbar}>
      {isNil(version) && <HistoryModalContent item={item} onCancel={props.onCancel} />}
      {!isNil(version) && (
        <div data-version-stage={version.id} className="contents">
          <HistoryModalVersion
            recordId={item.recordId}
            recordKind={item.recordKind}
            version={version}
          />
        </div>
      )}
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
