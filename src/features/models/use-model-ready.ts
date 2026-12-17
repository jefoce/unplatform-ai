'use client'

import { useEffect, useRef } from 'react'

import type { ModelInstallState } from '@/core/models/model-types'

interface UseModelReadyParams {
  state: ModelInstallState | null
  isOpen: boolean
  onReady: () => void
  onClose: (isOpen: boolean) => void
}

/**
 * Closes the dialog when a download that ran in it finishes.
 * onReady fires first so the caller can start the tool.
 */
export function useModelReady(params: UseModelReadyParams): void {
  const { state, isOpen, onReady, onClose } = params
  const wasActive = useRef(false)

  useEffect(() => {
    if (!isOpen) {
      wasActive.current = false

      return
    }

    if (state === 'downloading' || state === 'verifying') {
      wasActive.current = true
    }

    if (state === 'installed' && wasActive.current) {
      wasActive.current = false
      onReady()
      onClose(false)
    }
  }, [state, isOpen, onReady, onClose])
}
