'use client'

import { useEffect, useState } from 'react'

import { type CompareMode, isTypingTarget } from './compare-keys'

/**
 * Holds either compare target while the backslash key stays down.
 */
export function useHoldCompare(isEnabled: boolean): CompareMode | null {
  const [mode, setMode] = useState<CompareMode | null>(null)

  useEffect(() => {
    if (!isEnabled) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Backslash' || event.repeat || isTypingTarget(event.target)) {
        return
      }

      event.preventDefault()

      if (event.shiftKey) {
        setMode('root')
      } else {
        setMode('parent')
      }
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Backslash') {
        setMode(null)
      }
    }

    const handleBlur = () => {
      setMode(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
      setMode(null)
    }
  }, [isEnabled])

  if (!isEnabled) {
    return null
  }

  return mode
}
