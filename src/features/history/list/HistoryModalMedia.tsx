'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { CompareOverlay } from '@/features/history/compare/CompareOverlay'
import { useHistoryCompare } from '@/features/history/compare/use-history-compare'
import { useEditStack } from '@/features/history/details/use-edit-stack'
import { useHistoryVersionStore, viewedVersionOf } from '@/features/shared/history-version-store'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import { thumbUrl } from '@/lib/api/media-urls'
import { type HistoryItem, isImageItem } from '@/lib/feed/output-items'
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
 * Blurred thumb of the version on stage, undefined for the record cover.
 */
function versionBackdrop(
  item: HistoryItem,
  version: EditVersion | null,
): StageBackdrop | undefined {
  if (isNil(version)) {
    return undefined
  }

  const ref = editCoverRef({ recordId: item.recordId, versionId: version.id })

  return { kind: 'image', src: thumbUrl({ ref, w: 64, isBlurred: true }) }
}

/**
 * Viewer stage: media content plus the held compare overlay.
 */
export function HistoryModalMedia(props: HistoryModalMediaProps) {
  const { item, backdrop } = props
  const compare = useHistoryCompare(item)
  const { stack } = useEditStack(item.recordId, item.versionCount > 0)

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const hovered = useHistoryVersionStore((state) => {
    return state.hovered
  })

  let hoveredVersion: EditVersion | null = null

  if (isImageItem(item)) {
    hoveredVersion = viewedVersionOf(stack, hovered)
  }

  const version = hoveredVersion ?? viewedVersionOf(stack, viewed)

  const blurPreview = useBlurPreviewStore((state) => {
    if (state.recordId !== item.recordId) {
      return null
    }

    return state.image
  })

  const blurBand = useBlurPreviewStore((state) => {
    if (state.recordId !== item.recordId || !state.isBandVisible) {
      return null
    }

    return state.band
  })

  return (
    <MediaStage
      className="rounded-control"
      backdrop={versionBackdrop(item, version) ?? backdrop}
      nav={props.nav}
      toolbar={props.toolbar}
    >
      <div data-viewer-item={item.id} className="contents">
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
      </div>
      {!isNil(blurPreview) && (
        // eslint-disable-next-line @next/next/no-img-element -- The preview is a data URL sized by the server.
        <img
          src={blurPreview}
          alt=""
          data-blur-preview
          className="pointer-events-none absolute inset-0 size-full object-contain"
        />
      )}
      {!isNil(blurBand) && (
        // eslint-disable-next-line @next/next/no-img-element -- The band is a data URL sized by the server.
        <img
          src={blurBand}
          alt=""
          data-blur-focus-band
          className="pointer-events-none absolute inset-0 size-full object-contain"
        />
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
