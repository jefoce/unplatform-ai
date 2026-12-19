'use client'

import { type SyntheticEvent, useState } from 'react'
import { isNil } from 'lodash-es'
import { AlertTriangle } from 'lucide-react'

import { pixelAspect } from '@/core/media/aspect'
import { LazyVideo } from '@/features/player/LazyVideo'
import type { SeekKeys } from '@/features/player/use-player-input'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'
import { MediaBox } from '@/ui/MediaBox'
import { previewZoomKey } from '@/ui/zoom-store'
import { ZoomLayer } from '@/ui/ZoomLayer'

import type { PreviewItem } from './preview-store'
import { PreviewAudio } from './PreviewAudio'
import { StageImage } from './StageImage'

interface PreviewBodyProps {
  item: PreviewItem | undefined
  playerId: string
  seekKeys?: SeekKeys
  onReady?: () => void
}

interface LoadedSize {
  src: string
  aspect: number
}

/** Ratio of the decoded pixels, the truth over stored or EXIF-rotated sizes. */
function naturalAspectOf(image: HTMLImageElement): number | undefined {
  const { naturalWidth, naturalHeight } = image

  if (naturalWidth > 0 && naturalHeight > 0) {
    return naturalWidth / naturalHeight
  }

  return undefined
}

/** Upload size when both sides are positive, else 16 / 9. */
function storedAspectOf(item: PreviewItem): number {
  const aspect = pixelAspect(item.width, item.height)

  if (isNil(aspect)) {
    return 16 / 9
  }

  return aspect
}

/** Full-size video, audio or image for the current preview item. */
export function PreviewBody(props: PreviewBodyProps) {
  const { item, playerId, seekKeys } = props
  const [loadedSize, setLoadedSize] = useState<LoadedSize>()

  if (!item || item.missing === true) {
    return (
      <MediaBox aspect={16 / 9}>
        <div className="flex size-full flex-col items-center justify-center gap-2 text-sm text-danger">
          <AlertTriangle size={24} aria-hidden />
          File missing
        </div>
      </MediaBox>
    )
  }

  const ref = item.previewRef ?? `uploads/${item.id}`
  const storedAspect = storedAspectOf(item)
  const mime = item.kind === 'image' ? undefined : item.mime
  const src = mediaUrl(ref, mime)

  if (item.kind === 'video') {
    return (
      <MediaBox aspect={storedAspect}>
        <LazyVideo
          id={playerId}
          src={src}
          poster={thumbUrl({ ref, w: 960 })}
          alt={item.originalName}
          seekKeys={seekKeys}
          autoLoad
          className="size-full"
        />
      </MediaBox>
    )
  }

  if (item.kind === 'audio') {
    return <PreviewAudio item={item} src={src} />
  }

  const naturalAspect = loadedSize?.src === src ? loadedSize.aspect : undefined
  const aspect = naturalAspect ?? storedAspect

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const aspect = naturalAspectOf(event.currentTarget)

    if (!isNil(aspect)) {
      setLoadedSize({ src, aspect })
    }

    props.onReady?.()
  }

  return (
    <ZoomLayer resetKey={item.id} stateKey={previewZoomKey(item.id)} aspect={aspect}>
      <MediaBox aspect={aspect}>
        <StageImage
          src={src}
          mediaRef={ref}
          alt={item.originalName}
          fit="contain"
          previewSrc={thumbUrl({ ref, w: 960 })}
          onLoad={handleImageLoad}
        />
      </MediaBox>
    </ZoomLayer>
  )
}
