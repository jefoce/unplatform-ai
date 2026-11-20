'use client'

import { useCallback, useRef, useState } from 'react'

import type { MattingRunRequest } from './matting-action'

export interface MattingDialogState {
  isDialogOpen: boolean
  openDialog: (requests: MattingRunRequest[]) => void
  onDialogOpenChange: (isOpen: boolean) => void
  takePending: () => MattingRunRequest[]
}

/**
 * Pending requests held while the RMBG pack downloads.
 */
export function useMattingDialog(): MattingDialogState {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const pending = useRef<MattingRunRequest[]>([])

  const openDialog = useCallback((requests: MattingRunRequest[]) => {
    pending.current = requests
    setIsDialogOpen(true)
  }, [])

  const takePending = useCallback((): MattingRunRequest[] => {
    const requests = pending.current

    pending.current = []
    setIsDialogOpen(false)

    return requests
  }, [])

  const handleDialogOpenChange = useCallback((isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      pending.current = []
    }
  }, [])

  return {
    isDialogOpen,
    openDialog,
    onDialogOpenChange: handleDialogOpenChange,
    takePending,
  }
}
