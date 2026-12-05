import { toast } from 'sonner'

import { messageOf } from '@/core/errors'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'

interface NotifyToolQueuedParams {
  kind: ToolKind
  isDuplicate: boolean
}

/**
 * Queued toast shared by the prompt bar and the tool panels.
 */
export function notifyToolQueued(params: NotifyToolQueuedParams): void {
  const { kind, isDuplicate } = params

  if (isDuplicate) {
    toast('Already queued')

    return
  }

  toast.success(`${TOOL_CATALOG[kind].verb} queued`)
}

/** Shows an error toast with the message of a caught value. */
export function toastError(error: unknown, fallback?: string): void {
  toast.error(messageOf(error, fallback))
}

/** Copies text, then toasts the success message or a fixed failure toast. */
export async function copyText(text: string, successMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(successMessage)
  } catch {
    toast.error('Copy failed')
  }
}
