import type { ClipboardPrepareBody, ClipboardPrepared } from '@/core/clipboard'
import { apiBlob, apiPost } from '@/lib/fetcher'

/**
 * Stages the file copy and PNG bytes for one clipboard request.
 */
export function prepareClipboardCopy(body: ClipboardPrepareBody): Promise<ClipboardPrepared> {
  return apiPost<ClipboardPrepared>('/api/clipboard/prepare', body)
}

/**
 * Reads the staged PNG bytes for a browser clipboard write.
 */
export function fetchClipboardPng(url: string): Promise<Blob> {
  return apiBlob(url)
}
