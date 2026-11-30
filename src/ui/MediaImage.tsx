'use client'

import { type CSSProperties, type SyntheticEvent, useLayoutEffect, useRef } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { MediaPlaceholder } from './MediaPlaceholder'
import { useImageSource } from './use-image-source'

type ImageFit = 'contain' | 'cover'

interface MediaImageProps {
  src: string
  alt: string
  fit: ImageFit
  previewSrc?: string
  shouldFadeIn?: boolean
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void
}

const FIT_CLASSES = {
  contain: 'object-contain',
  cover: 'object-cover',
} satisfies Record<ImageFit, string>

/**
 * True when this image already painted before React attached.
 * A still-loading image waits for its own load event.
 */
function needsLoad(image: HTMLImageElement | null, isLoaded: boolean): boolean {
  if (isLoaded || isNil(image)) {
    return false
  }

  return image.complete && image.naturalWidth > 0
}

/**
 * Fade-in style for an image that is still loading.
 * Undefined once it loaded or when fading is off.
 */
function fadeStyle(isLoaded: boolean, shouldFadeIn: boolean): CSSProperties | undefined {
  if (isLoaded || !shouldFadeIn) {
    return undefined
  }

  return { opacity: 0 }
}

/**
 * Full image over the cached thumb or a neutral cover.
 * Fades in once it loads unless shouldFadeIn is false.
 */
export function MediaImage(props: MediaImageProps) {
  const { src, alt, fit, previewSrc, shouldFadeIn = true } = props
  const { imageSrc, isLoaded, isFailed, handleLoad, handleError } = useImageSource(src)
  const imageRef = useRef<HTMLImageElement>(null)
  const fitClass = FIT_CLASSES[fit]

  useLayoutEffect(() => {
    const image = imageRef.current

    if (!needsLoad(image, isLoaded)) {
      return
    }

    handleLoad()
  }, [handleLoad, imageSrc, isLoaded])

  if (isEmpty(src)) {
    return <MediaPlaceholder kind="image" isFailed={false} />
  }

  if (isFailed) {
    return <MediaPlaceholder kind="image" isFailed />
  }

  const handleLoadEvent = (event: SyntheticEvent<HTMLImageElement>) => {
    handleLoad()
    props.onLoad?.(event)
  }

  const fade = fadeStyle(isLoaded, shouldFadeIn)

  return (
    <>
      {!isLoaded && isNil(previewSrc) && <MediaPlaceholder kind="image" isFailed={false} />}
      {!isLoaded && !isNil(previewSrc) && (
        // eslint-disable-next-line @next/next/no-img-element -- cached thumb shown while the original loads
        <img
          src={previewSrc}
          alt=""
          aria-hidden
          draggable={false}
          className={cn(
            'pointer-events-none absolute inset-0 size-full rounded-[inherit]',
            fitClass,
          )}
        />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- full original, not a thumb */}
      <img
        ref={imageRef}
        src={imageSrc}
        alt={alt}
        draggable={false}
        decoding="async"
        style={fade}
        className={cn(
          'absolute inset-0 size-full rounded-[inherit]',
          shouldFadeIn && 'transition-opacity duration-150',
          fitClass,
        )}
        onLoad={handleLoadEvent}
        onError={handleError}
      />
    </>
  )
}
