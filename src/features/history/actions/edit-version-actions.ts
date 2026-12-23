import { toast } from 'sonner'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { RecordKind } from '@/core/feed/grid-item'
import { dropDeletedMaskLinks } from '@/features/image-generator/drop-deleted-links'
import { detachEditVersion, getEditStack, removeEditVersion, setEditCover } from '@/lib/api/edits'
import { downloadRefUrl } from '@/lib/api/media-urls'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { pinDraftLinksForDelete } from './pin-draft-links'

interface EditActionParams {
  recordId: string
  versionId: string
  recordKind: RecordKind
}

async function refreshFeed(recordKind: RecordKind): Promise<void> {
  if (recordKind === 'video') {
    await refreshHistoryFeeds()

    return
  }

  await refreshImages()
}

async function setCover(params: EditActionParams): Promise<boolean> {
  const { recordId, versionId, recordKind } = params

  try {
    await setEditCover({ recordId, versionId })
    await refreshFeed(recordKind)
    toast.success('Cover updated')

    return true
  } catch (error) {
    toastError(error)

    return false
  }
}

interface DeleteEditVersionParams extends EditActionParams {
  hasChildren: boolean
}

async function deleteVersion(params: DeleteEditVersionParams): Promise<boolean> {
  const { recordId, versionId, hasChildren, recordKind } = params

  try {
    await pinDraftLinksForDelete({ recordId, versionId })
    await removeEditVersion({ recordId, versionId, hasChildren })
    dropDeletedMaskLinks({ recordId, versionId })
    await refreshFeed(recordKind)
    toast.success('Version deleted')

    return true
  } catch (error) {
    toastError(error)

    return false
  }
}

async function detachVersion(params: EditActionParams): Promise<string | null> {
  const { recordId, versionId, recordKind } = params

  try {
    const result = await detachEditVersion({ recordId, versionId })

    await refreshFeed(recordKind)
    toast.success('Saved as new card')

    return result.recordId
  } catch (error) {
    toastError(error)

    return null
  }
}

function triggerDownload(ref: string): void {
  const anchor = document.createElement('a')

  anchor.href = downloadRefUrl(ref)
  anchor.download = ''
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

const EXPORT_STACK_TIMEOUT_MS = 20_000

/**
 * Loads the export stack, retrying once after a timeout or a transient error.
 */
async function loadExportStack(recordId: string) {
  const init = { signal: AbortSignal.timeout(EXPORT_STACK_TIMEOUT_MS) }

  try {
    return await getEditStack(recordId, init)
  } catch {
    return getEditStack(recordId, { signal: AbortSignal.timeout(EXPORT_STACK_TIMEOUT_MS) })
  }
}

async function exportEditVersions(recordId: string): Promise<void> {
  try {
    const stack = await loadExportStack(recordId)

    const versions = stack.versions.filter((version) => {
      return version.status === 'completed'
    })

    for (const version of versions) {
      triggerDownload(editCoverRef({ recordId, versionId: version.id }))
      await pause(150)
    }

    toast.success(`Exporting ${String(versions.length)} versions`)
  } catch (error) {
    toastError(error, 'Export failed. Try again.')
  }
}

/**
 * Downloads one version through the same export route the batch uses.
 */
function downloadEditVersion(recordId: string, versionId: string): void {
  triggerDownload(editCoverRef({ recordId, versionId }))
}

export { deleteVersion, detachVersion, downloadEditVersion, exportEditVersions, setCover }
