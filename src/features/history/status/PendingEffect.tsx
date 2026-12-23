'use client'

import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import type { PendingImageMap } from './pending-images'
import { type Tone, TONE_NAMES } from './status-tone'
import { usePendingImages } from './use-pending-images'

interface PendingEffectProps {
  tone: Tone
}

type PendingPlayState = 'running' | 'paused'

interface PendingLayerStyleParams {
  playState: PendingPlayState
  image: string | null
}

interface PendingToneImages {
  glow: string | null
  ring: string | null
  halo: string | null
}

interface PendingToneImagesParams {
  images: PendingImageMap | null
  tone: Tone
}

const EMPTY_TONE_IMAGES: PendingToneImages = { glow: null, ring: null, halo: null }

function toneImagesFor(params: PendingToneImagesParams): PendingToneImages {
  const { images, tone } = params

  if (isNil(images)) {
    return EMPTY_TONE_IMAGES
  }

  return images[tone]
}

function pendingLayerStyle(params: PendingLayerStyleParams): CSSProperties {
  const { playState, image } = params
  const hasImage = !isNil(image)
  const backgroundImage = hasImage ? `url("${image}")` : undefined

  return { animationPlayState: playState, backgroundImage }
}

/**
 * Centered glow and soft conic rings in the status tone.
 * The animations pause while the card is off screen or the page is hidden.
 */
export function PendingEffect(props: PendingEffectProps) {
  const { tone } = props
  const ref = useRef<HTMLDivElement>(null)
  const [isOnScreen, setIsOnScreen] = useState(true)
  const [isVisible, setIsVisible] = useState(true)
  const images = usePendingImages(ref)

  useEffect(() => {
    const node = ref.current

    if (isNil(node) || typeof IntersectionObserver === 'undefined') {
      return
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        setIsOnScreen(entry.isIntersecting)
      }
    })

    observer.observe(node)

    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    const handleVisibility = (): void => {
      setIsVisible(document.visibilityState !== 'hidden')
    }

    handleVisibility()
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const isRunning = isOnScreen && isVisible
  const playState: PendingPlayState = isRunning ? 'running' : 'paused'

  return (
    <div ref={ref} aria-hidden className="pending-effect" data-pending-effect="">
      {TONE_NAMES.map((name) => {
        const isActive = name === tone
        const layerState: PendingPlayState = isActive ? playState : 'paused'
        const layerClass = isActive ? 'opacity-100' : 'opacity-0'
        const toneImages = toneImagesFor({ images, tone: name })
        const glowImage = toneImages.glow
        const ringImage = toneImages.ring
        const haloImage = toneImages.halo

        return (
          <div key={name} data-tone={name} className={cn('pending-tone', layerClass)}>
            <div
              className="pending-glow"
              style={pendingLayerStyle({ playState: layerState, image: glowImage })}
            />
            {name !== 'red' && (
              <>
                <div
                  className="pending-halo"
                  style={pendingLayerStyle({ playState: layerState, image: haloImage })}
                />
                <div
                  className="pending-ring"
                  style={pendingLayerStyle({ playState: layerState, image: ringImage })}
                />
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
