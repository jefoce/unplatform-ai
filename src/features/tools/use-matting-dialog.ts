'use client'

import { useCallback, useRef, useState } from 'react'

import type { MattingRunRequest } from './matting-action'

export interface MattingDialogState {
  isDialogOpen: boolean
  dialogModelId: string | null
  openDialog: (requests: MattingRunRequest[]) => void
  openDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  takePending: () => MattingRunRequest[]
}

/**
 * Pending requests held while the matting pack downloads.
 */
export function useMattingDialog(): MattingDialogState {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [dialogModelId, setDialogModelId] = useState<string | null>(null)
  const pending = useRef<MattingRunRequest[]>([])

  const openDialog = useCallback((requests: MattingRunRequest[]) => {
    pending.current = requests
    setDialogModelId(requests[0]?.source.modelId ?? null)
    setIsDialogOpen(true)
  }, [])

  const openDownload = useCallback((modelId: string) => {
    pending.current = []
    setDialogModelId(modelId)
    setIsDialogOpen(true)
  }, [])

  const takePending = useCallback((): MattingRunRequest[] => {
    const requests = pending.current

    pending.current = []
    setDialogModelId(null)
    setIsDialogOpen(false)

    return requests
  }, [])

  const handleDialogOpenChange = useCallback((isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      pending.current = []
      setDialogModelId(null)
    }
  }, [])

  return {
    isDialogOpen,
    dialogModelId,
    openDialog,
    openDownload,
    onDialogOpenChange: handleDialogOpenChange,
    takePending,
  }
}
