'use client'

import type { CSSProperties } from 'react'

import {
  BLUR_DOTS_FADE_MS,
  BLUR_PHOTO_CROSSFADE_MS,
  useBlurPreviewStore,
} from '@/features/tools/blur-preview-store'
import { cn } from '@/lib/cn'
import { CHECKER_STYLE } from '@/ui/AlphaChecker'

import { BlurDepthScan } from './BlurDepthScan'

const DOTS_DIM_BRIGHTNESS = 0.35

interface BlurPreviewLayerProps {
  image: string
  depth: string | null
  focusDepth: number | null
  focus: number | null
  hasAlpha: boolean
  isContain: boolean
  className?: string
}

/**
 * The blurred photo, its focus dots and the checker behind its alpha pixels.
 * The checker is the photo's own background, so it never grows past the photo.
 */
export function BlurPreviewLayer(props: BlurPreviewLayerProps) {
  const { image, depth, focusDepth, focus, hasAlpha, isContain, className } = props

  const isDotsVisible = useBlurPreviewStore((state) => {
    return state.isDotsVisible
  })

  const photoClasses = isContain ? 'max-h-full max-w-full object-contain' : 'size-full object-cover'
  const filter = isDotsVisible ? `brightness(${String(DOTS_DIM_BRIGHTNESS)})` : 'none'

  // Hiding holds the photo dimmed for the dot fade, then crossfades it back.
  let transitionDelay = `${String(BLUR_DOTS_FADE_MS)}ms`

  if (isDotsVisible) {
    transitionDelay = '0ms'
  }

  const style: CSSProperties = {
    filter,
    transitionDuration: `${String(BLUR_PHOTO_CROSSFADE_MS)}ms`,
    transitionDelay,
  }

  if (hasAlpha) {
    Object.assign(style, CHECKER_STYLE)
  }

  return (
    <div
      data-blur-preview-layer
      className={cn('relative grid size-full place-items-center overflow-hidden', className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- The preview is a data URL sized by the server. */}
      <img
        src={image}
        alt=""
        data-blur-preview
        data-blur-bar-preview-image
        data-blur-photo
        data-blur-photo-dimmed={isDotsVisible}
        className={cn(
          'pointer-events-none transition-[filter] motion-reduce:transition-none',
          photoClasses,
        )}
        style={style}
      />
      <BlurDepthScan
        depthUrl={depth}
        focus={focus}
        focusDepth={focusDepth}
        isVisible={isDotsVisible}
      />
    </div>
  )
}
