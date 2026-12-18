'use client'

import { isNil } from 'lodash-es'
import { Maximize2 } from 'lucide-react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { cn } from '@/lib/cn'
import { formatSecondsExact } from '@/lib/format'
import { RetryImage } from '@/ui/RetryImage'

import { AudioReference } from './AudioReference'
import { ReferenceBrokenOverlay } from './ReferenceBrokenOverlay'

export interface ReferenceThumbMedia {
  audioSrc: string
  imageSrc: string | null
  videoDuration: number | null
}

interface ReferenceThumbBodyProps {
  media: ReferenceThumbMedia
  audioUpload?: UploadItem
  name: string
  previewLabel: string
  isAudio: boolean
  isBroken: boolean
  isMissing: boolean
  isOpenable: boolean
  isPreviewShown: boolean
  onOpenPreview?: () => void
  onRelink?: () => void
  onRemove?: () => void
}

interface VisibleMedia {
  audioSrc: string
  audioUpload?: UploadItem
  imageSrc: string | null
  videoDuration: number | null
}

interface VisibleMediaParams {
  isBroken: boolean
  media: ReferenceThumbMedia
  audioUpload?: UploadItem
}

function visibleMedia(params: VisibleMediaParams): VisibleMedia {
  const { isBroken, media, audioUpload } = params

  if (isBroken) {
    return {
      audioSrc: media.audioSrc,
      audioUpload: undefined,
      imageSrc: null,
      videoDuration: null,
    }
  }

  return {
    audioSrc: media.audioSrc,
    audioUpload,
    imageSrc: media.imageSrc,
    videoDuration: media.videoDuration,
  }
}

/**
 * Inner tile art for a reference: image, audio, badge, broken and preview states.
 */
export function ReferenceThumbBody(props: ReferenceThumbBodyProps) {
  const { name, previewLabel, isAudio, isBroken, isMissing, isOpenable, isPreviewShown } = props

  const { audioSrc, audioUpload, imageSrc, videoDuration } = visibleMedia({
    isBroken,
    media: props.media,
    audioUpload: props.audioUpload,
  })

  return (
    <div
      className={cn(
        'absolute inset-0 overflow-hidden rounded-[inherit]',
        !isAudio && 'bg-surface-2 ring-1 ring-line-strong ring-inset',
      )}
    >
      {!isNil(imageSrc) && (
        <RetryImage
          src={imageSrc}
          alt={name}
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full rounded-[inherit] bg-scrim/40 object-cover"
        />
      )}

      {!isNil(audioUpload) && <AudioReference upload={audioUpload} src={audioSrc} name={name} />}

      {!isNil(videoDuration) && (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded-chip bg-scrim/60 px-1 text-xxs font-medium text-fg tabular-nums">
          {formatSecondsExact(videoDuration)}
        </span>
      )}

      {isBroken && (
        <ReferenceBrokenOverlay
          isMissing={isMissing}
          label={previewLabel}
          onRelink={props.onRelink}
          onRemove={props.onRemove}
        />
      )}

      {isOpenable && (
        <button
          type="button"
          onClick={props.onOpenPreview}
          aria-label={`Preview ${previewLabel}`}
          className="absolute inset-0 z-0 size-full cursor-pointer"
        />
      )}

      {isPreviewShown && (
        <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:opacity-100">
          <span className="flex size-7 items-center justify-center rounded-full bg-solid-overlay text-fg">
            <Maximize2 size={12} aria-hidden />
          </span>
        </span>
      )}
    </div>
  )
}
