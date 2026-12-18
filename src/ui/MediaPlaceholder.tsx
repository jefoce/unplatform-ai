'use client'

import { Image as ImageIcon, Music, Video } from 'lucide-react'

import type { MediaKind } from '@/core/media/media-types'
import { cn } from '@/lib/cn'

const PLACEHOLDER_ICONS = {
  image: ImageIcon,
  video: Video,
  audio: Music,
  unknown: ImageIcon,
}

interface MediaPlaceholderProps {
  kind: MediaKind
  isFailed: boolean
  hasCheckerBackdrop?: boolean
}

/**
 * Neutral cover behind a loading image, kept with a hint once the image fails.
 * On a checkerboard the cover stays clear, so the pattern reads through the load.
 */
export function MediaPlaceholder(props: MediaPlaceholderProps) {
  const { kind, isFailed, hasCheckerBackdrop = false } = props
  const Icon = PLACEHOLDER_ICONS[kind]
  const hint = isFailed ? "Can't load" : undefined
  const coverTint = hasCheckerBackdrop ? 'bg-transparent' : 'bg-surface-2'

  return (
    <span
      aria-hidden
      title={hint}
      data-media-placeholder={kind}
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center text-fg-2/40',
        coverTint,
      )}
    >
      <Icon className="size-6" aria-hidden />
    </span>
  )
}
