'use client'

import type { SceneRender } from '@/core/schemas/scene-record'
import { LazyVideo } from '@/features/player/LazyVideo'
import { mediaUrl, uploadThumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'

const THUMB_WIDTH = 640
const FITS = { poster: 'cover', video: 'cover' } as const

interface SceneCardMediaProps {
  render: SceneRender
}

/** Picture of the scene. A clip plays on hover in the player of the Video tab. */
export function SceneCardMedia(props: SceneCardMediaProps) {
  const { uploadId, kind } = props.render
  const poster = uploadThumbUrl(uploadId, THUMB_WIDTH)

  if (kind === 'video') {
    return (
      <LazyVideo
        id={`scene-${uploadId}`}
        src={mediaUrl(`uploads/${uploadId}`)}
        poster={poster}
        fits={FITS}
        hoverPlay
        className="size-full"
      />
    )
  }

  return <RetryImage src={poster} alt="" loading="lazy" className="size-full object-cover" />
}
