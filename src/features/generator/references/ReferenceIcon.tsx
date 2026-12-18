'use client'

import { Image as ImageIcon, Music, Video } from 'lucide-react'

import type { MediaKind } from '@/core/media/media-types'

const ICONS = {
  image: ImageIcon,
  video: Video,
  audio: Music,
  unknown: ImageIcon,
}

interface ReferenceIconProps {
  kind: MediaKind
  size: number
}

/** Kind glyph shared by reference chips and the mention typeahead. */
export function ReferenceIcon(props: ReferenceIconProps) {
  const { kind, size } = props
  const Icon = ICONS[kind]

  return <Icon size={size} />
}
