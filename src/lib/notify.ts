import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { messageOf } from '@/core/errors'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { toolFriendlyError } from '@/core/tools/tool-errors'
import type { ToolKind } from '@/core/tools/tool-kind'

import { ApiError } from './fetcher'

function rawErrorText(error: unknown, fallback?: string): string {
  if (error instanceof ApiError && !isNil(error.details) && !isEmpty(error.details)) {
    return error.details.join(' ')
  }

  return messageOf(error, fallback)
}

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

/**
 * Shows an error toast.
 * Raw custom endpoint errors keep their readable translation.
 */
export function toastError(error: unknown, fallback?: string): void {
  const raw = rawErrorText(error, fallback)
  const friendly = toolFriendlyError(raw)

  if (isNil(friendly)) {
    toast.error(raw)

    return
  }

  let text = friendly.title

  if (!isNil(friendly.hint)) {
    text = `${friendly.title} ${friendly.hint}`
  }

  toast.error(text)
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
