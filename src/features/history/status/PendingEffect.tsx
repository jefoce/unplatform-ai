'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { type Tone, TONE_NAMES } from './status-tone'

interface PendingEffectProps {
  tone: Tone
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
  const playState = isRunning ? 'running' : 'paused'

  return (
    <div ref={ref} aria-hidden className="pending-effect" data-pending-effect="">
      {TONE_NAMES.map((name) => {
        const isActive = name === tone
        const layerState = isActive ? playState : 'paused'
        const layerClass = isActive ? 'opacity-100' : 'opacity-0'

        return (
          <div key={name} data-tone={name} className={cn('pending-tone', layerClass)}>
            <div className="pending-glow" style={{ animationPlayState: layerState }} />
            {name !== 'red' && (
              <>
                <div className="pending-halo" style={{ animationPlayState: layerState }} />
                <div className="pending-ring" style={{ animationPlayState: layerState }} />
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
