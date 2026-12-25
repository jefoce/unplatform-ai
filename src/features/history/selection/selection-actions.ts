import { isEmpty, isNil, map } from 'lodash-es'
import { toast } from 'sonner'

import type { ImageOutputRef } from '@/core/api/image'
import { isNonEmptyString } from '@/core/guards'
import { downloadBase } from '@/core/media/file-names'
import { plural } from '@/core/text'
import { withRecordNote } from '@/features/shared/timeline-uses'
import {
  type HistoryItem,
  type ImageGridItem,
  isImageItem,
  isVideoItem,
  type VideoGridItem,
} from '@/lib/feed/history-item'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'
import type { ImageSaveRef, SaveResult } from '@/lib/platform/types'
import { confirmAction } from '@/ui/confirm'

import { batchAction, batchImageAction } from './batch-actions'

interface SelectionSplit {
  videos: VideoGridItem[]
  images: ImageGridItem[]
}

function splitSelection(items: HistoryItem[]): SelectionSplit {
  return {
    videos: items.filter(isVideoItem),
    images: items.filter(isImageItem),
  }
}

function imageRefs(items: ImageGridItem[]): ImageOutputRef[] {
  return items.map((item) => {
    if (isNil(item.output)) {
      return { recordId: item.recordId, outputId: null }
    }

    return { recordId: item.recordId, outputId: item.id }
  })
}

/** Saved image outputs as platform save refs, skipping unfinished outputs. */
export function imageSaveRefs(items: ImageGridItem[]): ImageSaveRef[] {
  return items.flatMap((item): ImageSaveRef[] => {
    if (item.output?.status !== 'saved') {
      return []
    }

    const name = downloadBase(item.source)

    return [{ recordId: item.recordId, outputId: item.id, file: item.output.file, name }]
  })
}

/** Completed videos and saved image outputs have a file to download. */
export function isDownloadable(item: HistoryItem): boolean {
  if (isVideoItem(item)) {
    return item.status === 'completed'
  }

  return item.output?.status === 'saved'
}

async function refreshSelection(split: SelectionSplit): Promise<void> {
  const tasks: Promise<unknown>[] = []

  if (!isEmpty(split.videos)) {
    tasks.push(refreshHistoryFeeds())
  }

  if (!isEmpty(split.images)) {
    tasks.push(refreshImages())
  }

  await Promise.all(tasks)
}

/**
 * Reports what was saved, what the target folder already held and what the route skipped.
 */
function reportSaveResult(result: SaveResult, noun: 'image' | 'video'): void {
  if (result.saved === 0 && result.duplicates > 0 && result.skipped === 0) {
    toast.success('All files are already in the folder.')

    return
  }

  if (result.saved === 0 && result.skipped === 0) {
    return
  }

  if (result.saved > 0) {
    reportSaved(result, noun)
  }

  if (result.skipped > 0) {
    toast.error(`${plural(result.skipped, noun)} could not be saved`)
  }
}

function reportSaved(result: SaveResult, noun: 'image' | 'video'): void {
  if (result.duplicates > 0) {
    toast.success(`Saved ${result.saved}, ${result.duplicates} already in the folder`)

    return
  }

  if (isNonEmptyString(result.folder)) {
    toast.success(`${plural(result.saved, noun)} saved to ${result.folder}`)

    return
  }

  const startedText =
    result.saved === 1
      ? 'Download started'
      : `${result.saved} downloads started. Allow multiple downloads if asked.`

  toast.success(startedText)
}

interface SaveCompletedParams {
  split: SelectionSplit
  isSingleSelection: boolean
}

async function saveSingleVideo(params: SaveCompletedParams): Promise<boolean> {
  const { split, isSingleSelection } = params

  if (!isSingleSelection || !isEmpty(split.images) || split.videos.length !== 1) {
    return false
  }

  const [item] = split.videos

  if (isNil(item)) {
    return false
  }

  const isSaved = await platform.saveVideo(item.source)

  if (isSaved) {
    toast.success('Video saved')
  }

  return true
}

async function saveCompleted(params: SaveCompletedParams): Promise<void> {
  const { split, isSingleSelection } = params

  if (await saveSingleVideo({ split, isSingleSelection })) {
    return
  }

  if (!isEmpty(split.videos)) {
    const records = split.videos.map((item) => {
      return item.source
    })

    reportSaveResult(await platform.saveVideos(records), 'video')
  }

  if (!isEmpty(split.images)) {
    reportSaveResult(await platform.saveImages(imageSaveRefs(split.images)), 'image')
  }
}

/** Saves completed videos and saved image outputs, platform dialogs own the prompts. */
export async function downloadSelected(items: HistoryItem[]): Promise<void> {
  const completed = items.filter(isDownloadable)
  const skipped = items.length - completed.length

  if (skipped > 0) {
    toast(`${skipped} not finished, skipped`)
  }

  if (isEmpty(completed)) {
    return
  }

  const split = splitSelection(completed)
  const isSingleSelection = items.length === 1

  try {
    await saveCompleted({ split, isSingleSelection })
  } catch (error) {
    toastError(error)
  }
}

export async function confirmDelete(items: HistoryItem[]): Promise<boolean> {
  const { videos, images } = splitSelection(items)
  const count = items.length
  const isImageSelection = !isEmpty(images) && isEmpty(videos)
  const noun = isImageSelection ? 'image' : 'video'

  const message = await withRecordNote(
    'The files are removed from your computer.',
    map(items, 'recordId'),
  )

  return confirmAction({
    title: `Delete ${plural(count, noun)}?`,
    message,
    confirmLabel: 'Delete',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })
}

export async function deleteSelected(items: HistoryItem[]): Promise<void> {
  const split = splitSelection(items)

  const [videoResult, imageResult] = await Promise.all([
    batchAction(
      split.videos.map((item) => {
        return item.id
      }),
      { action: 'delete' },
    ),
    batchImageAction(imageRefs(split.images), { action: 'delete' }),
  ])

  const done = [...videoResult.done, ...imageResult.done]
  const skipped = [...videoResult.skipped, ...imageResult.skipped]

  const skippedActive = skipped.filter((item) => {
    return item.reason === 'active'
  }).length

  const verb = skippedActive === 1 ? 'was' : 'were'
  const skippedText = `${skippedActive} still generating ${verb} skipped`

  if (isEmpty(done)) {
    const errorText = skippedActive > 0 ? `Nothing deleted. ${skippedText}.` : 'Nothing deleted'

    toast.error(errorText)
  } else {
    const successText =
      skippedActive > 0 ? `Deleted ${done.length}. ${skippedText}.` : `Deleted ${done.length}`

    toast.success(successText)
  }

  await refreshSelection(split)
}
