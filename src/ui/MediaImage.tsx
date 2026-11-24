'use client'

import { type CSSProperties, type SyntheticEvent, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { MediaPlaceholder } from './MediaPlaceholder'
import { useImageSource } from './use-image-source'

type ImageFit = 'contain' | 'cover'

interface MediaImageProps {
  src: string
  alt: string
  fit: ImageFit
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void
}

const FIT_CLASSES = {
  contain: 'object-contain',
  cover: 'object-cover',
} satisfies Record<ImageFit, string>

/**
 * Full image over a neutral cover, faded in once the browser loads it.
 */
export function MediaImage(props: MediaImageProps) {
  const { src, alt, fit } = props
  const { imageSrc, isLoaded, isFailed, handleLoad, handleError } = useImageSource(src)
  const imageRef = useRef<HTMLImageElement>(null)
  const fitClass = FIT_CLASSES[fit]
  let fade: CSSProperties | undefined

  if (!isLoaded) {
    fade = { opacity: 0 }
  }

  useEffect(() => {
    const image = imageRef.current

    if (isLoaded || isNil(image) || !image.complete || image.naturalWidth === 0) {
      return
    }

    handleLoad()
  }, [handleLoad, imageSrc, isLoaded])

  if (isFailed) {
    return <MediaPlaceholder kind="image" isFailed />
  }

  const handleLoadEvent = (event: SyntheticEvent<HTMLImageElement>) => {
    handleLoad()
    props.onLoad?.(event)
  }

  return (
    <>
      <MediaPlaceholder kind="image" isFailed={false} />
      {/* eslint-disable-next-line @next/next/no-img-element -- full original, not a thumb */}
      <img
        ref={imageRef}
        src={imageSrc}
        alt={alt}
        draggable={false}
        decoding="async"
        style={fade}
        className={cn(
          'absolute inset-0 size-full rounded-[inherit] transition-opacity duration-150',
          fitClass,
        )}
        onLoad={handleLoadEvent}
        onError={handleError}
      />
    </>
  )
}
