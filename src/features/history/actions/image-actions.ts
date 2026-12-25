'use client'

import { isEmpty, isNil, uniq } from 'lodash-es'
import { toast } from 'sonner'

import { isCustomPresetId } from '@/core/presets/custom'
import { reuseInputFor } from '@/core/presets/reuse-input'
import { reuseModelNotice } from '@/core/presets/reuse-notice'
import { snapshotTitle } from '@/core/record-source'
import { type ImageGenerationInput } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { rememberPresetTitle } from '@/features/generator/model/preset-title'
import { dropDeletedMaskLinks } from '@/features/image-generator/drop-deleted-links'
import { loadImageInput } from '@/features/image-generator/load-image-input'
import { maskRefIdsOf } from '@/features/image-generator/mask-doc'
import { confirmMaskReplacedByReuse } from '@/features/image-generator/mask-replace'
import { cancelGrace } from '@/features/shared/cancel-grace'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { closeViewers } from '@/features/viewers/close-viewers'
import { fetchUploadsByIds } from '@/lib/api/generations'
import {
  cancelImageRequest,
  deleteImageOutput as deleteOutput,
  deleteImageRecord,
  revealImageOutput,
  setOutputFavorite,
} from '@/lib/api/images'
import { markFavoriteChange } from '@/lib/favorite-epoch'
import type { ImageGridItem } from '@/lib/feed/history-item'
import { patchImageFeeds, readImageFeedPages, refreshImages } from '@/lib/image-feed-refresh'
import { favoriteFromPages, patchFavorite } from '@/lib/image-page-patch'
import { createKeyedQueue } from '@/lib/keyed-queue'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { imageSaveRefs } from '../selection/selection-actions'
import { type ReuseSwapNotice, showApplyNotice } from './apply-notice'
import { pinDraftLinksForDelete } from './pin-draft-links'
import { hasSceneRefs, restoreSource } from './restore-inputs'
import { openToolForModel } from './reuse-tool-model'

const inFlightFavorites = new Map<string, boolean>()
const favoriteQueue = createKeyedQueue()

/** Cancels an image still inside the submit grace window. */
export function cancelImageGrace(id: string): Promise<void> {
  return cancelGrace({
    request: () => {
      return cancelImageRequest(id)
    },
    refresh: refreshImages,
    successText: 'Image cancelled',
  })
}

export async function favoriteImageItem(item: ImageGridItem): Promise<void> {
  const feeds = await readImageFeedPages()

  const isCurrentFavorite =
    favoriteFromPages({ pages: feeds.flat(), outputId: item.id }) ?? item.favorite

  const isFavorite = !isCurrentFavorite

  if (inFlightFavorites.get(item.id) === isFavorite) {
    return
  }

  inFlightFavorites.set(item.id, isFavorite)
  markFavoriteChange(item.id)

  await patchImageFeeds((pages) => {
    return patchFavorite({ pages, outputId: item.id, favorite: isFavorite })
  })

  await favoriteQueue.run(item.id, async (isLast) => {
    try {
      await setOutputFavorite({ recordId: item.recordId, outputId: item.id, favorite: isFavorite })
    } catch (error) {
      toastError(error)
    } finally {
      if (inFlightFavorites.get(item.id) === isFavorite) {
        inFlightFavorites.delete(item.id)
      }
    }

    if (isLast()) {
      await refreshImages()
    }
  })
}

/** Saves one saved image output, surfacing only real saves and failures as a toast. */
export async function saveImageItem(item: ImageGridItem): Promise<void> {
  const [ref] = imageSaveRefs([item])

  if (isNil(ref)) {
    return
  }

  try {
    const result = await platform.saveImages([ref])

    if (result.saved > 0) {
      toast.success('Image saved')
    }
  } catch (error) {
    toastError(error)
  }
}

/** Deletes one output, or the whole record when it failed before saving. */
export async function deleteImageItem(item: ImageGridItem): Promise<void> {
  await pinDraftLinksForDelete({ recordId: item.recordId })

  if (isNil(item.output)) {
    await deleteImageRecord(item.recordId)
  } else {
    await deleteOutput({ recordId: item.recordId, outputId: item.id })
  }

  dropDeletedMaskLinks({ recordId: item.recordId })
  await refreshImages()
}

/**
 * Reveals the saved output in the file manager.
 */
export async function revealImageItem(item: ImageGridItem): Promise<void> {
  try {
    await revealImageOutput({ recordId: item.recordId, outputId: item.id })
  } catch (error) {
    toastError(error)
  }
}

function reuseUploadIds(input: ImageGenerationInput): string[] {
  const ids = [...input.references, ...maskRefIdsOf(input.maskDoc ?? null)]

  if (!isNil(input.maskPrimaryImageId)) {
    ids.push(input.maskPrimaryImageId)
  }

  return uniq(ids)
}

async function reuseUploads(input: ImageGenerationInput): Promise<UploadItem[]> {
  const ids = reuseUploadIds(input)

  if (isEmpty(ids)) {
    return []
  }

  return fetchUploadsByIds(ids)
}

interface ApplyReuseParams {
  input: ImageGenerationInput
  title: string
  sourceRecordId?: string | null
  maskVersionId?: string | null
  swap?: ReuseSwapNotice
}

let latestReuse = 0

/**
 * Loads one generation input into the image generator.
 * The last request wins. An older one that finishes later changes nothing.
 */
export async function applyReuseImageInput(params: ApplyReuseParams): Promise<void> {
  const { input, title, sourceRecordId = null, maskVersionId = null } = params
  const request = (latestReuse += 1)
  const resolved = reuseInputFor(input).result

  const notice = reuseModelNotice(resolved, input.presetId)

  const isMaskInput = !isNil(input.maskDoc) && !isNil(input.maskPrimaryImageId)

  if (
    isCustomPresetId(input.presetId) &&
    (await openToolForModel({ presetId: input.presetId, kind: 'image' }))
  ) {
    setWorkspaceTab('image')
    closeViewers()

    return
  }

  const uploads = await reuseUploads(input)

  if (request !== latestReuse) {
    return
  }

  // Asked last, so a mask opened while the uploads loaded is not dropped without a question.
  if (!isMaskInput && !(await confirmMaskReplacedByReuse())) {
    return
  }

  if (request !== latestReuse) {
    return
  }

  rememberPresetTitle(input.presetId, title)
  loadImageInput({ input, resolved, uploads, sourceRecordId, maskVersionId })

  setWorkspaceTab('image')
  closeViewers()

  showApplyNotice({ input, notice, presetId: resolved.presetId, swap: params.swap })
}

/**
 * Loads the record settings, references and seed into the image generator.
 */
export async function reuseImagePrompt(item: ImageGridItem): Promise<void> {
  const { source } = item

  try {
    let { input } = source

    if (hasSceneRefs(source.inputsSnapshot)) {
      const restored = await restoreSource({
        recordId: item.recordId,
        recordKind: 'image',
        source,
      })

      input = restored.input
    }

    await applyReuseImageInput({
      input,
      title: snapshotTitle(source),
      sourceRecordId: item.recordId,
    })
  } catch (error) {
    toastError(error)
  }
}
