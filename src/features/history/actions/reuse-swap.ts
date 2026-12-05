'use client'

import { toast } from 'sonner'

const SWAP_DURATION_MS = 8_000

const notifiedDrafts = new Set<string>()

interface ReuseSwapParams {
  draftKey: string
  message: string
  onUndo: () => void
}

/**
 * Shows the model swap once per draft, with an Undo that restores the old model.
 */
export function showReuseSwap(params: ReuseSwapParams): void {
  const { draftKey, message, onUndo } = params

  if (notifiedDrafts.has(draftKey)) {
    return
  }

  notifiedDrafts.add(draftKey)

  toast.info(message, {
    duration: SWAP_DURATION_MS,
    action: { label: 'Undo', onClick: onUndo },
  })
}

/**
 * Test hook: forget the drafts notified in this session.
 */
export function resetReuseSwaps(): void {
  notifiedDrafts.clear()
}
