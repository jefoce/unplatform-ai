'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

/**
 * Centered glow and thin conic ring behind a pending card status.
 * The animations pause while the card is off screen.
 */
export function PendingEffect() {
  const ref = useRef<HTMLDivElement>(null)
  const [isOnScreen, setIsOnScreen] = useState(true)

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

  const playState = isOnScreen ? 'running' : 'paused'

  return (
    <div ref={ref} aria-hidden className="pending-effect" data-pending-effect="">
      <div className="pending-glow" style={{ animationPlayState: playState }} />
      <div className="pending-ring" style={{ animationPlayState: playState }} />
    </div>
  )
}
