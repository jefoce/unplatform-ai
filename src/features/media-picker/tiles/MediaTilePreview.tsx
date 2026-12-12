'use client'

import { isNil } from 'lodash-es'
import { Play } from 'lucide-react'

import type { MediaKind } from '@/core/media/media-types'
import { cn } from '@/lib/cn'
import { formatSecondsExact } from '@/lib/format'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { RetryImage } from '@/ui/RetryImage'

interface MediaTilePreviewProps {
  kind: MediaKind
  thumbSrc: string
  hasAlpha: boolean
  durationSec?: number
}

/**
 * Thumbnail, broken fallback and kind overlays for a media tile.
 */
export function MediaTilePreview(props: MediaTilePreviewProps) {
  const { kind, thumbSrc, hasAlpha, durationSec } = props
  const isPreviewable = kind === 'image' || kind === 'video'
  const isVideo = kind === 'video'

  let preview = (
    <RetryImage
      src={thumbSrc}
      loading="lazy"
      alt=""
      kind={kind}
      className={cn(
        'pointer-events-none absolute inset-0 size-full rounded-[inherit] object-cover',
        !hasAlpha && 'bg-vignette-mid',
      )}
    />
  )

  if (hasAlpha) {
    preview = (
      <AlphaChecker className="pointer-events-none absolute inset-0 rounded-[inherit]">
        {preview}
      </AlphaChecker>
    )
  }

  return (
    <>
      {isPreviewable && preview}

      {isVideo && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-vignette-soft">
          <Play className="size-7 fill-current" aria-hidden />
        </span>
      )}

      {isVideo && !isNil(durationSec) && durationSec > 0 && (
        <span className="pointer-events-none absolute right-1.5 bottom-1.5 rounded-chip bg-vignette px-1 text-xxs">
          {formatSecondsExact(durationSec)}
        </span>
      )}
    </>
  )
}
