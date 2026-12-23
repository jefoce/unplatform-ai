'use client'

import { X } from 'lucide-react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { AudioReference } from '@/features/shared/references/AudioReference'
import { mediaUrl } from '@/lib/api/media-urls'

import { trackHint } from './track-hint'

interface AudioTrackFileProps {
  upload: UploadItem
  clipSec: number
  onRemove: () => void
}

/** The chosen track: listen, remove, and what the clip does with its length. */
export function AudioTrackFile(props: AudioTrackFileProps) {
  const { upload, clipSec } = props

  return (
    <div className="space-y-1.5">
      <div className="group relative h-14 concentric glass-control p-1">
        <AudioReference
          upload={upload}
          src={mediaUrl(`uploads/${upload.id}`, upload.mime)}
          name={upload.originalName}
        />
        <button
          type="button"
          onClick={props.onRemove}
          aria-label="Remove audio track"
          className="absolute -top-1.5 -right-1.5 z-20 hidden size-6 items-center justify-center rounded-full bg-solid-overlay text-fg group-hover:flex hover:bg-stage pointer-coarse:flex"
        >
          <X size={12} aria-hidden />
        </button>
      </div>
      <p className="truncate text-xxs text-fg-2">
        Audio track · {trackHint(upload.durationSec, clipSec)} · {upload.originalName}
      </p>
    </div>
  )
}
