'use client'

import { useEffect } from 'react'

import { checkMissing } from './missing-store'

function handleVisible(): void {
  if (document.visibilityState === 'visible') {
    void checkMissing()
  }
}

/** Looks for missing files when the timeline opens and when the window comes back. */
export function useMissingCheck(): void {
  useEffect(() => {
    void checkMissing()
    document.addEventListener('visibilitychange', handleVisible)

    return () => {
      document.removeEventListener('visibilitychange', handleVisible)
    }
  }, [])
}
