'use client'

import type { ReactNode } from 'react'

import { isNonEmptyString } from '@/core/guards'
import { LazyVideo } from '@/features/player/LazyVideo'
import { StageImage } from '@/features/preview/StageImage'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { type HistoryItem, itemAspect } from '@/lib/feed/history-item'
import { posterSrc } from '@/lib/feed/record-media'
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
      <MediaBox aspect={itemAspect(item)}>
        <LazyVideo
          key={item.mediaSrc}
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
    <ZoomLayer resetKey={item.id} stateKey={recordZoomKey(item.recordId)} aspect={itemAspect(item)}>
      <MediaBox aspect={itemAspect(item)} overlay={overlay} isContentHidden={isMediaHidden}>
        {content}
      </MediaBox>
    </ZoomLayer>
  )
}
