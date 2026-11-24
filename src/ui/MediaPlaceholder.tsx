'use client'

import { Image as ImageIcon, Music, Video } from 'lucide-react'

import type { MediaKind } from '@/core/media/media-types'

const PLACEHOLDER_ICONS = {
  image: ImageIcon,
  video: Video,
  audio: Music,
}

interface MediaPlaceholderProps {
  kind: MediaKind
  isFailed: boolean
}

/**
 * Neutral cover behind a loading image, kept with a hint once the image fails.
 */
export function MediaPlaceholder(props: MediaPlaceholderProps) {
  const { kind, isFailed } = props
  const Icon = PLACEHOLDER_ICONS[kind]
  const hint = isFailed ? "Can't load" : undefined

  return (
    <span
      aria-hidden
      title={hint}
      data-media-placeholder={kind}
      className="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface-2 text-fg-2/40"
    >
      <Icon className="size-6" aria-hidden />
    </span>
  )
}
