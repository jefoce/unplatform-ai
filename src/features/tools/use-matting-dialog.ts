'use client'

import { useCallback, useRef, useState } from 'react'

import type { MattingRunRequest } from './matting-action'

export interface MattingDialogState {
  isDialogOpen: boolean
  openDialog: (request: MattingRunRequest) => void
  onDialogOpenChange: (isOpen: boolean) => void
  takePending: () => MattingRunRequest | null
}

/**
 * Pending request held while the RMBG pack downloads.
 */
export function useMattingDialog(): MattingDialogState {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const pending = useRef<MattingRunRequest | null>(null)

  const openDialog = useCallback((request: MattingRunRequest) => {
    pending.current = request
    setIsDialogOpen(true)
  }, [])

  const takePending = useCallback((): MattingRunRequest | null => {
    const request = pending.current

    pending.current = null
    setIsDialogOpen(false)

    return request
  }, [])

  const handleDialogOpenChange = useCallback((isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      pending.current = null
    }
  }, [])

  return {
    isDialogOpen,
    openDialog,
    onDialogOpenChange: handleDialogOpenChange,
    takePending,
  }
}
