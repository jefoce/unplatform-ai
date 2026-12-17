'use client'

import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import { cn } from '@/lib/cn'

import { MediaPlaceholder } from './MediaPlaceholder'
import { useImageSource } from './use-image-source'

interface RetryImageProps {
  src: string
  alt: string
  className?: string
  kind?: MediaKind
  placeholder?: ReactNode
  hasCheckerBackdrop?: boolean
  loading?: 'lazy' | 'eager'
  decoding?: 'async' | 'sync' | 'auto'
  draggable?: boolean
  'aria-hidden'?: boolean
}

/**
 * Image with a neutral cover until it loads. A failed load retries once,
 * then keeps the cover with a short hint.
 */
export function RetryImage(props: RetryImageProps) {
  const {
    src,
    alt,
    className,
    kind = 'image',
    placeholder,
    hasCheckerBackdrop = false,
    loading,
    decoding,
    draggable: isDraggable,
    'aria-hidden': isAriaHidden,
  } = props

  const { imageSrc, isLoaded, isFailed, handleLoad, handleError } = useImageSource(src)
  const imageRef = useRef<HTMLImageElement>(null)

  const isSrcEmpty = isEmpty(src)

  useLayoutEffect(() => {
    const image = imageRef.current

    if (isLoaded || isNil(image) || !image.complete || image.naturalWidth === 0) {
      return
    }

    handleLoad()
  }, [handleLoad, imageSrc, isLoaded])

  if (isSrcEmpty) {
    if (!isNil(placeholder)) {
      return placeholder
    }

    return <MediaPlaceholder kind={kind} isFailed={false} hasCheckerBackdrop={hasCheckerBackdrop} />
  }

  if (isFailed) {
    if (!isNil(placeholder)) {
      return placeholder
    }

    return <MediaPlaceholder kind={kind} isFailed hasCheckerBackdrop={hasCheckerBackdrop} />
  }

  let cover = placeholder

  if (isNil(cover)) {
    cover = (
      <MediaPlaceholder kind={kind} isFailed={false} hasCheckerBackdrop={hasCheckerBackdrop} />
    )
  }

  let fade: CSSProperties | undefined

  if (!isLoaded) {
    fade = { opacity: 0 }
  }

  return (
    <>
      {!isLoaded && cover}
      {/* eslint-disable-next-line @next/next/no-img-element -- posters are pre-sized thumbs */}
      <img
        ref={imageRef}
        src={imageSrc}
        alt={alt}
        style={fade}
        className={cn('relative transition-opacity duration-150', className)}
        loading={loading}
        decoding={decoding}
        draggable={isDraggable}
        aria-hidden={isAriaHidden}
        onLoad={handleLoad}
        onError={handleError}
      />
    </>
  )
}
