import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import {
  buildClipboardPayload,
  type ClipboardKind,
  clipboardMenuItem,
  clipboardSuccessMessage,
} from '@/core/clipboard'
import { messageOf } from '@/core/errors'
import { prepareClipboardCopy } from '@/lib/api/clipboard'
import { platform } from '@/lib/platform'
import { clipboardSupport } from '@/lib/platform/clipboard-support'

export interface CopyMediaToClipboardParams {
  kind: ClipboardKind
  recordId: string
  outputId: string | null
  versionId: string | null
  onDownload: () => void
}

/**
 * Copies one image or video to the clipboard and reports the outcome.
 */
export async function copyMediaToClipboard(params: CopyMediaToClipboardParams): Promise<void> {
  const { kind, recordId, outputId, versionId, onDownload } = params

  try {
    const support = clipboardSupport()
    const entry = clipboardMenuItem({ kind, isCompleted: true, support })

    if (isNil(entry)) {
      throw new Error('Copy is not available here')
    }

    const prepared = await prepareClipboardCopy({
      kind,
      recordId,
      outputId,
      versionId,
      hasFileReference: support.canCopyFile,
    })

    const payload = buildClipboardPayload({ prepared, support })

    if (isNil(payload)) {
      throw new Error('Nothing to copy')
    }

    await platform.copyClipboard(payload)
    toast.success(clipboardSuccessMessage(kind))
  } catch (error) {
    toast.error(messageOf(error, 'Could not copy'), {
      action: { label: 'Download', onClick: onDownload },
    })
  }
}
