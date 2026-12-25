import { isEmpty, isNil, uniqBy } from 'lodash-es'
import { toast } from 'sonner'
import { mutate } from 'swr'

import { acceptFiles } from '@/core/media/media-kinds'
import type { UploadItem } from '@/core/schemas/upload-item'
import { pickUpload } from '@/features/media-picker/picker/picker-run'
import {
  type PickerRequest,
  type PickerToggleMode,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'
import { linkDroppedPaths } from '@/features/shared/link-dropped'
import { uploadFiles } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { ingestTarget } from './ingest-target'
import { hasOpenDialog } from './open-dialog'
import {
  KEPT_IN_UPLOADS_TOAST,
  reportSkipped,
  routeToDraft,
  type UploadDestination,
  uploadDestination,
} from './upload-destination'

function revalidateUploads(): void {
  void mutate(
    (key) => {
      return Array.isArray(key) && key[0] === 'uploads'
    },
    undefined,
    { revalidate: true },
  )
}

interface AddResult {
  skipped: number
  reason: string | null
}

/** Adds each new upload once, leaving attached ids alone without counting them. */
function applyAdd(mode: PickerToggleMode, items: UploadItem[]): AddResult {
  const unique = uniqBy(items, 'id')
  const selected = mode.getSelectedIds()
  let skipped = 0
  let reason: string | null = null

  for (const item of unique) {
    if (selected.includes(item.id)) {
      continue
    }

    const blocked = mode.canAdd(item)

    if (!isNil(blocked)) {
      skipped += 1
      reason ??= blocked

      continue
    }

    mode.onAdd(item)
  }

  return { skipped, reason }
}

function pickFirst(request: PickerRequest, items: UploadItem[]): void {
  const [first] = items

  if (isNil(first) || request.mode.kind !== 'pick') {
    return
  }

  pickUpload(request.mode, first)
}

const BLOCKED_DROP_TOAST = 'Close the open window first'

/**
 * Routes uploads into the picker or draft they were added to.
 */
export function routeUploads(
  items: UploadItem[],
  destination: UploadDestination = uploadDestination(),
): void {
  const request = destination.picker

  if (isNil(request)) {
    if (hasOpenDialog()) {
      toast(KEPT_IN_UPLOADS_TOAST)

      return
    }

    routeToDraft(items, destination)

    return
  }

  if (useMediaPickerStore.getState().request !== request) {
    revalidateUploads()
    toast(KEPT_IN_UPLOADS_TOAST)

    return
  }

  if (request.mode.kind === 'pick') {
    pickFirst(request, items)

    return
  }

  const added = applyAdd(request.mode, items)

  revalidateUploads()

  if (added.skipped > 0) {
    reportSkipped({ count: added.skipped, reason: added.reason ?? 'unsupported file' })
  }
}

/**
 * Filters by the open picker or active tab, uploads the accepted files and routes the result.
 */
export async function routeFiles(files: File[]): Promise<void> {
  if (isNil(useMediaPickerStore.getState().request) && hasOpenDialog()) {
    toast(BLOCKED_DROP_TOAST)

    return
  }

  const destination = uploadDestination()
  const { isPicker, kinds, extensions } = ingestTarget()

  const { accepted, skipped } = acceptFiles({ files, kinds, extensions })

  if (isPicker && skipped > 0) {
    reportSkipped({ count: skipped, reason: 'unsupported file' })
  } else if (skipped > 0) {
    const suffix = skipped === 1 ? '' : 's'

    toast(`Skipped ${skipped} unsupported file${suffix}`)
  }

  if (isEmpty(accepted)) {
    return
  }

  try {
    const items = await uploadFiles(accepted)

    routeUploads(items, destination)
  } catch (error) {
    toastError(error)
  }
}

/** Links dropped desktop paths into the open picker or the active tab. */
export async function ingestDroppedPaths(paths: string[]): Promise<void> {
  if (isNil(useMediaPickerStore.getState().request) && hasOpenDialog()) {
    toast(BLOCKED_DROP_TOAST)

    return
  }

  const destination = uploadDestination()
  const { kinds, extensions } = ingestTarget()

  try {
    const items = await linkDroppedPaths({ paths, kinds, extensions })

    routeUploads(items, destination)
  } catch (error) {
    toastError(error)
  }
}
