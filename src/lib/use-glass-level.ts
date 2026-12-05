'use client'

import { useEffect } from 'react'

import { selectGlassLevel, useGlassStore } from './glass-store'

/**
 * Applies the effective glass level to <html>.
 * Full shows as Light on Linux, and the stored level is never rewritten.
 */
export function useGlassLevel(): void {
  const level = useGlassStore(selectGlassLevel)

  useEffect(() => {
    const isLinux = document.documentElement.dataset.os === 'linux'
    const isFullOnLinux = isLinux && level === 'full'
    const applied = isFullOnLinux ? 'light' : level

    document.documentElement.dataset.glass = applied
  }, [level])
}
