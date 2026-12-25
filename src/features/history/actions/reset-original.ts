import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import { mutate } from 'swr'

import { rootVersion } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditStack } from '@/core/schemas/edit-stack'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { setEditCover } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

interface ResetOriginalParams {
  recordKind: RecordKind
  stack: EditStack
}

interface ShowVersionParams extends ResetOriginalParams {
  versionId: string
}

/**
 * Id of the original when another version is on show, else null.
 */
export function resettableRootId(stack: EditStack | null): string | null {
  if (isNil(stack)) {
    return null
  }

  const root = rootVersion(stack.versions)

  if (isNil(root) || root.id === stack.coverId || root.status !== 'completed') {
    return null
  }

  return root.id
}

async function showVersion(params: ShowVersionParams): Promise<void> {
  const { recordKind, stack, versionId } = params
  const { recordId } = stack

  await mutate(editStackKey(recordId), setEditCover({ recordId, versionId }), {
    revalidate: false,
  })

  const versions = useHistoryVersionStore.getState()

  // An open viewer follows, a closed one keeps its own selection.
  if (versions.viewed?.recordId === recordId) {
    versions.openVersion({ recordId, versionId })
  }

  if (recordKind === 'video') {
    await refreshHistoryFeeds()
  } else {
    await refreshImages()
  }
}

/**
 * Shows the original of an item again. The edited versions stay in its list, so Undo
 * only moves the cover back.
 */
export async function resetToOriginal(params: ResetOriginalParams): Promise<void> {
  const { recordKind, stack } = params
  const versionId = resettableRootId(stack)

  if (isNil(versionId)) {
    return
  }

  const handleUndo = (): void => {
    void showVersion({ recordKind, stack, versionId: stack.coverId }).catch(toastError)
  }

  try {
    await showVersion({ recordKind, stack, versionId })
    toast.success('Back to the original', { action: { label: 'Undo', onClick: handleUndo } })
  } catch (error) {
    toastError(error)
  }
}
