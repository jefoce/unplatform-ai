'use client'

import { useEffect } from 'react'

import { holdStep } from './scene-store'

function handleDown(): void {
  holdStep(true)
}

function handleUp(): void {
  holdStep(false)
}

/** One drag is one undo step: of a slider, a key on the timeline, or a dot in the picture. */
export function useDragSteps(): void {
  useEffect(() => {
    window.addEventListener('pointerdown', handleDown, true)
    window.addEventListener('pointerup', handleUp, true)
    window.addEventListener('pointercancel', handleUp, true)

    return () => {
      window.removeEventListener('pointerdown', handleDown, true)
      window.removeEventListener('pointerup', handleUp, true)
      window.removeEventListener('pointercancel', handleUp, true)
      handleUp()
    }
  }, [])
}
