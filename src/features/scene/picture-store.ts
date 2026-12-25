import { useEffect, useRef } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { create } from 'zustand'

import type { PictureSource, Thumbnails } from './thumbnails'

interface PictureState {
  urls: Record<string, string>
}

const usePictureStore = create<PictureState>(() => {
  return { urls: {} }
})

const waiting = new Map<string, PictureSource>()

/** Draws a few waiting tile pictures. Called before each frame, so scrolling stays smooth. */
export function drawPictures(thumbnails: Thumbnails, limit: number): void {
  const batch = [...waiting].slice(0, limit)

  if (isEmpty(batch)) {
    return
  }

  const urls = { ...usePictureStore.getState().urls }

  for (const [id, source] of batch) {
    waiting.delete(id)
    urls[id] = thumbnails.draw(source)
  }

  usePictureStore.setState({ urls })
}

/** Picture of a tile, drawn once when the tile first shows. */
export function usePicture(id: string, source: PictureSource | null): string | null {
  const url = usePictureStore((state) => {
    return state.urls[id] ?? null
  })

  // The first source is enough: an id always names the same picture.
  const sourceRef = useRef(source)

  useEffect(() => {
    if (isNil(url) && !isNil(sourceRef.current)) {
      waiting.set(id, sourceRef.current)
    }

    return () => {
      waiting.delete(id)
    }
  }, [id, url])

  return url
}
