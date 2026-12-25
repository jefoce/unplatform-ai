'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import type { EditorClip } from '@/core/editor/types'
import { editorMediaUrl } from '@/lib/api/editor'
import { thumbUrl } from '@/lib/api/media-urls'

const THUMB_WIDTH = 240

function pictureUrl(clip: EditorClip): string | null {
  if (clip.kind === 'video') {
    return editorMediaUrl('strip', clip.sourceRef)
  }

  if (clip.kind === 'image') {
    return thumbUrl({ ref: clip.sourceRef, w: THUMB_WIDTH })
  }

  return null
}

/** Filmstrip of a video or the thumbnail of an image, once it has loaded. */
export function useClipPicture(clip: EditorClip): HTMLImageElement | null {
  const [picture, setPicture] = useState<HTMLImageElement | null>(null)
  const url = pictureUrl(clip)

  useEffect(() => {
    if (isNil(url)) {
      return
    }

    const image = new Image()

    const handleLoad = () => {
      setPicture(image)
    }

    image.addEventListener('load', handleLoad)
    image.src = url

    return () => {
      image.removeEventListener('load', handleLoad)
    }
  }, [url])

  return picture
}
