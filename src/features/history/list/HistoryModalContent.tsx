'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { isNonEmptyString } from '@/core/guards'
import { videoRecordAspect } from '@/core/media/aspect'
import { LazyVideo } from '@/features/player/LazyVideo'
import { StageImage } from '@/features/preview/StageImage'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import {
  type HistoryItem,
  itemAspect,
  posterSrc,
  type VideoGridItem,
} from '@/lib/feed/output-items'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MediaBox } from '@/ui/MediaBox'
import { recordZoomKey } from '@/ui/zoom-store'
import { ZoomLayer } from '@/ui/ZoomLayer'

import { HistoryModalStatus } from './HistoryModalStatus'

interface HistoryModalContentProps {
  item: HistoryItem
  onCancel: () => void
  isSuspended?: boolean
  overlay?: ReactNode
  isMediaHidden?: boolean
}

function videoAspectOf(item: VideoGridItem): number {
  const [width, height] = videoRecordAspect(item.source).split('/').map(Number)

  const isValid =
    !isNil(width) &&
    !isNil(height) &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    height > 0

  if (!isValid) {
    return 16 / 9
  }

  return width / height
}

function aspectOf(item: HistoryItem): number {
  if (item.recordKind === 'video') {
    return videoAspectOf(item)
  }

  return itemAspect(item)
}

/**
 * Completed video, completed image, or the running and failed status panel.
 */
export function HistoryModalContent(props: HistoryModalContentProps) {
  const { item, isSuspended = false, overlay, isMediaHidden = false } = props

  const viewerPlaceholder = useHistoryViewerStore((state) => {
    return state.placeholderSrc
  })

  if (item.status !== 'completed') {
    if (item.recordKind === 'video') {
      return (
        <div className="@container w-full max-w-2xl">
          <HistoryModalStatus item={item} onCancel={props.onCancel} />
        </div>
      )
    }

    return null
  }

  if (item.recordKind === 'video') {
    const poster = posterSrc(item.source, 1280) ?? ''
    const videoPoster = poster === '' ? undefined : poster

    return (
      <MediaBox aspect={aspectOf(item)}>
        <LazyVideo
          key={item.id}
          id={`modal-${item.id}`}
          src={item.mediaSrc}
          poster={videoPoster}
          fits={{ poster: 'contain', video: 'contain' }}
          seekKeys="shiftArrows"
          autoLoad
          isSuspended={isSuspended}
          className="size-full"
        />
      </MediaBox>
    )
  }

  let previewSrc: string | undefined

  if (isNonEmptyString(viewerPlaceholder)) {
    previewSrc = viewerPlaceholder
  }

  // A 1280 stage thumb renders slower than the original from local disk, so the
  // viewer opens on the original. Only a grid thumb the tile already loaded
  // paints first. A stepped item has none, so it adds no second thumb width.
  const image = (
    <StageImage
      src={item.mediaSrc}
      stageSrc={item.mediaSrc}
      alt={item.prompt}
      fit="cover"
      previewSrc={previewSrc}
    />
  )

  let content = image

  if (item.hasAlpha) {
    content = <AlphaChecker className="absolute inset-0">{image}</AlphaChecker>
  }

  return (
    <ZoomLayer resetKey={item.id} stateKey={recordZoomKey(item.recordId)} aspect={aspectOf(item)}>
      <MediaBox aspect={aspectOf(item)} overlay={overlay} isContentHidden={isMediaHidden}>
        {content}
      </MediaBox>
    </ZoomLayer>
  )
}
