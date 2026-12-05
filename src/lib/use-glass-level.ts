'use client'

import { useEffect } from 'react'

import { selectGlassLevel, useGlassStore } from './glass-store'

/**
 * Applies the effective glass level to <html>.
 * Drops Full to Light on Linux.
 */
export function useGlassLevel(): void {
  const level = useGlassStore(selectGlassLevel)

  const setLevel = useGlassStore((state) => {
    return state.setLevel
  })

  useEffect(() => {
    if (document.documentElement.dataset.os === 'linux' && level === 'full') {
      document.documentElement.dataset.glass = 'light'
      setLevel('light')

      return
    }

    document.documentElement.dataset.glass = level
  }, [level, setLevel])
}
