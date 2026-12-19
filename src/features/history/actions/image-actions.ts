'use client'

import { isEmpty, isNil, keyBy, uniq } from 'lodash-es'
import { toast } from 'sonner'

import type { MaskDoc } from '@/core/mask/areas'
import { isCustomPresetId } from '@/core/presets/custom'
import { reuseInputFor } from '@/core/presets/reuse-input'
import { reuseModelNotice } from '@/core/presets/reuse-notice'
import { snapshotTitle } from '@/core/record-source'
import { type ImageGenerationInput, knownImageMaskMode } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { rememberPresetTitle } from '@/features/generator/model/preset-title'
import { dropDeletedMaskLinks } from '@/features/image-generator/drop-deleted-links'
import { maskRefIdsOf } from '@/features/image-generator/mask-doc'
import { confirmMaskReplacedByReuse } from '@/features/image-generator/mask-replace'
import { useImageGeneratorStore } from '@/features/image-generator/store'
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
import type { ImageGridItem } from '@/lib/feed/output-items'
import { patchImageFeeds, readImageFeedPages, refreshImages } from '@/lib/image-feed-refresh'
import { favoriteFromPages, patchFavorite } from '@/lib/image-page-patch'
import { createKeyedQueue } from '@/lib/keyed-queue'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { imageSaveRefs } from '../selection/selection-actions'
import { type ReuseSwapNotice, showApplyNotice } from './apply-notice'
import { pinDraftLinksForDelete } from './pin-draft-links'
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

interface RestoreMaskStateParams {
  input: ImageGenerationInput
  uploads: UploadItem[]
  doc: MaskDoc | null
  fallbackSourceRecordId?: string | null
}

function restoreMaskState(params: RestoreMaskStateParams): void {
  const { input, uploads, doc, fallbackSourceRecordId = null } = params
  const primaryImageId = input.maskPrimaryImageId ?? null
  const store = useImageGeneratorStore.getState()

  if (isNil(doc) || isNil(primaryImageId)) {
    // A stale mask must not keep the bar in mask mode when the record has none.
    // clearMask can restore the old mask prompt, so the reused prompt wins after it.
    store.clearMask()
    store.setPrompt(input.prompt)
    useImageGeneratorStore.setState({ uploadsById: keyBy(uploads, 'id') })

    return
  }

  store.restoreMask({
    doc,
    primaryImageId,
    sourceRecordId: input.maskSourceRecordId ?? fallbackSourceRecordId,
    prompt: input.prompt,
    masks: input.masks ?? [],
    uploads,
    maskMode: knownImageMaskMode(input.maskMode),
  })
}

interface RestoreReuseMaskParams {
  input: ImageGenerationInput
  uploads: UploadItem[]
  sourceRecordId: string | null
}

function restoreReuseMask(params: RestoreReuseMaskParams): void {
  const { input, uploads, sourceRecordId } = params

  restoreMaskState({
    input,
    uploads,
    doc: input.maskDoc ?? null,
    fallbackSourceRecordId: sourceRecordId,
  })
}

interface RestoreEditMaskParams {
  input: ImageGenerationInput
  uploads: UploadItem[]
  parentVersionId: string
}

function restoreEditMask(params: RestoreEditMaskParams): void {
  const { input, uploads, parentVersionId } = params
  const maskDoc = input.maskDoc ?? null

  if (isNil(maskDoc)) {
    restoreMaskState({ input, uploads, doc: null })

    return
  }

  restoreMaskState({ input, uploads, doc: { ...maskDoc, primaryVersionId: parentVersionId } })
}

interface ApplyReuseParams {
  input: ImageGenerationInput
  title: string
  sourceRecordId?: string | null
  maskVersionId?: string | null
  swap?: ReuseSwapNotice
}

/**
 * Loads one generation input into the image generator.
 */
export async function applyReuseImageInput(params: ApplyReuseParams): Promise<void> {
  const { input, title, sourceRecordId = null, maskVersionId = null } = params
  const store = useImageGeneratorStore.getState()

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

  if (!isNil(store.maskPrimaryImageId) && !isMaskInput) {
    const isReplaced = await confirmMaskReplacedByReuse()

    if (!isReplaced) {
      return
    }
  }

  const uploads = await reuseUploads(input)

  rememberPresetTitle(input.presetId, title)
  store.setPreset(resolved.presetId)
  store.setPrompt(input.prompt)
  store.setCount(input.count)
  store.setAspectRatio(resolved.options.aspectRatio)
  store.setResolution(resolved.options.resolution)
  store.setQuality(resolved.options.quality)
  store.setBackground(resolved.options.background)
  store.setComplexity(resolved.options.complexity)
  store.setSeed(input.seed)

  store.replaceReferences(
    uploads.filter((upload) => {
      return input.references.includes(upload.id)
    }),
  )

  if (isNil(maskVersionId)) {
    restoreReuseMask({ input, uploads, sourceRecordId })
  } else {
    restoreEditMask({ input, uploads, parentVersionId: maskVersionId })
  }

  setWorkspaceTab('image')
  closeViewers()

  showApplyNotice({ input, notice, presetId: resolved.presetId, swap: params.swap })
}

/**
 * Loads the record settings, references and seed into the image generator.
 */
export async function reuseImagePrompt(item: ImageGridItem): Promise<void> {
  try {
    await applyReuseImageInput({
      input: item.source.input,
      title: snapshotTitle(item.source),
      sourceRecordId: item.recordId,
    })
  } catch (error) {
    toastError(error)
  }
}
