'use client'

import { useEffect } from 'react'

import { useBoolean } from '@/lib/use-boolean'

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement
}

/**
 * True while the backslash key is down, the compare key of the viewer.
 */
export function useCompareKey(): boolean {
  const { value: isHeld, on, off } = useBoolean(false)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.code !== 'Backslash' || event.repeat || isTyping(event.target)) {
        return
      }

      event.preventDefault()
      on()
    }

    const handleKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Backslash') {
        off()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', off)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', off)
    }
  }, [on, off])

  return isHeld
}
