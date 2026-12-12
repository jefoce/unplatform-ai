'use client'

import { isNil } from 'lodash-es'
import type { CSSProperties, ReactNode } from 'react'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { HistoryItem } from '@/lib/feed/output-items'

import { HistoryModalContent } from './HistoryModalContent'
import { HistoryModalVersion } from './HistoryModalVersion'

const HIDDEN_MEDIA_STYLE: CSSProperties = { visibility: 'hidden' }

interface HistoryModalStageProps {
  item: HistoryItem
  version: EditVersion | null
  isSuspended: boolean
  onCancel: () => void
  overlay?: ReactNode
  isMediaHidden?: boolean
}

/**
 * Viewer media for the record cover or one version.
 * A selected run row hides the media behind its overlay.
 */
export function HistoryModalStage(props: HistoryModalStageProps) {
  const { item, version, isSuspended } = props
  const mediaStyle = isSuspended ? HIDDEN_MEDIA_STYLE : undefined

  return (
    <div
      data-viewer-item={item.id}
      data-run-hidden={isSuspended}
      className="contents"
      style={mediaStyle}
    >
      {isNil(version) && (
        <HistoryModalContent
          item={item}
          onCancel={props.onCancel}
          isSuspended={isSuspended}
          overlay={props.overlay}
          isMediaHidden={props.isMediaHidden}
        />
      )}
      {!isNil(version) && (
        <div data-version-stage={version.id} className="contents">
          <HistoryModalVersion
            recordId={item.recordId}
            recordKind={item.recordKind}
            version={version}
            isSuspended={isSuspended}
            overlay={props.overlay}
            isMediaHidden={props.isMediaHidden}
          />
        </div>
      )}
    </div>
  )
}
