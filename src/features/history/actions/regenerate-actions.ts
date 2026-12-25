import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadsById } from '@/core/api/uploads'
import { inputForSubmit } from '@/core/input-for-submit'
import { extWithDot } from '@/core/media/media-kinds'
import { normalizeForPreset } from '@/core/normalize-input'
import { findPreset } from '@/core/presets'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset } from '@/core/presets/image'
import { reuseInputFor } from '@/core/presets/reuse-input'
import { reuseModelNotice } from '@/core/presets/reuse-notice'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { knownImageInput } from '@/core/schemas/image-record'
import { useGeneratorStore } from '@/features/generator/store/store'
import { watchMaskRun } from '@/features/image-generator/mask-runs'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { confirmMlxMemory, isMlxPreset } from '@/features/shared/confirm-mlx-memory'
import { showReuseSwap } from '@/features/shared/reuse-swap'
import { closeViewers } from '@/features/viewers/close-viewers'
import { refreshCredits } from '@/lib/api/credits'
import { createGeneration } from '@/lib/api/generations'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { createImage } from '@/lib/api/images'
import {
  type HistoryItem,
  type ImageGridItem,
  isVideoItem,
  type VideoGridItem,
} from '@/lib/feed/history-item'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { reuseImagePrompt } from './image-actions'
import { rerunRecord } from './record-actions'
import { hasSceneRefs, restoreSource } from './restore-inputs'

function joinNotice(notice: string | null, notes: string[]): string | null {
  if (isEmpty(notes)) {
    return notice
  }

  const text = `${notes.join('. ')}.`

  if (isNil(notice)) {
    return text
  }

  return `${notice} ${text}`
}

function uploadsFromRecord(record: GenerationRecord): UploadsById {
  const uploads: UploadsById = {}

  for (const [id, item] of Object.entries(record.inputsSnapshot)) {
    uploads[id] = {
      id,
      source: item.source,
      kind: item.kind,
      mime: '',
      ext: extWithDot(item.originalName).slice(1),
      originalName: item.originalName,
      sizeBytes: 0,
      createdAt: record.createdAt,
    }
  }

  return uploads
}

/** The input of a record for the model that runs it now. */
function videoInputOf(record: GenerationRecord) {
  const reused = reuseInputFor(record.input)
  const preset = findPreset(reused.result.presetId)

  if (isNil(preset)) {
    return { reused, normalizedInput: reused.input, normalizedNotes: [] }
  }

  const normalized = normalizeForPreset({
    input: reused.input,
    preset,
    uploads: uploadsFromRecord(record),
  })

  return { reused, normalizedInput: normalized.input, normalizedNotes: normalized.notes }
}

function generatingMessage(count: number): string {
  if (count > 1) {
    return 'Generating images'
  }

  return 'Generating image'
}

/**
 * Shows the swapped-model notice, or the fallback success when nothing changed.
 */
interface ReuseToastParams {
  notice: string | null
  fallback: string
  draftKey: string
  presetId: string
  onUndo: () => void
}

function toastReuse(params: ReuseToastParams): void {
  const { notice, fallback, draftKey, presetId, onUndo } = params

  if (isNil(notice)) {
    toast.success(fallback)

    return
  }

  showReuseSwap({ draftKey, message: notice, presetId, onUndo })
}

const inFlightRegenerates = new Set<string>()

async function regenerateVideo(item: VideoGridItem): Promise<void> {
  const presetId = item.source.input.presetId

  if (isCustomPresetId(presetId) && isNil(findPreset(presetId))) {
    await rerunRecord(item.source)
    closeViewers()

    return
  }

  let source: Pick<typeof item.source, 'input' | 'inputsSnapshot'> = item.source

  if (hasSceneRefs(source.inputsSnapshot)) {
    const restored = await restoreSource({
      recordId: item.source.id,
      recordKind: 'video',
      source: item.source,
    })

    source = { ...item.source, ...restored }
  }

  const { reused, normalizedInput, normalizedNotes } = videoInputOf({
    ...item.source,
    ...source,
  })

  const notice = joinNotice(
    reuseModelNotice(reused.result, item.source.input.presetId),
    normalizedNotes,
  )

  const submit = inputForSubmit(normalizedInput)

  if (isMlxPreset(submit.presetId) && !(await confirmMlxMemory(submit))) {
    return
  }

  await createGeneration(submit, newIdempotencyKey())
  await Promise.all([refreshHistoryFeeds(), refreshCredits(true)])

  toastReuse({
    notice,
    fallback: 'Generation starts in 10s',
    draftKey: 'video',
    presetId: reused.result.presetId,
    onUndo: () => {
      useGeneratorStore.getState().setPreset(item.source.input.presetId)
    },
  })

  closeViewers()
}

async function regenerateImage(item: ImageGridItem): Promise<void> {
  if (
    isCustomPresetId(item.source.input.presetId) &&
    isNil(findImagePreset(item.source.input.presetId))
  ) {
    await reuseImagePrompt(item)

    return
  }

  let source: Pick<typeof item.source, 'input' | 'inputsSnapshot'> = item.source

  if (hasSceneRefs(source.inputsSnapshot)) {
    const restored = await restoreSource({
      recordId: item.source.id,
      recordKind: 'image',
      source: item.source,
    })

    source = { ...item.source, ...restored }
  }

  const reused = reuseInputFor(source.input)
  let input = reused.input

  if (item.source.seedLocked === false) {
    input = { ...input, seed: null }
  }

  if (isMlxPreset(input.presetId) && !(await confirmMlxMemory(input))) {
    return
  }

  const created = await createImage(knownImageInput(input), newIdempotencyKey())

  watchMaskRun(created)
  await Promise.all([refreshImages(), refreshCredits(true)])

  toastReuse({
    notice: reuseModelNotice(reused.result, item.source.input.presetId),
    fallback: generatingMessage(item.source.input.count),
    draftKey: 'image',
    presetId: reused.result.presetId,
    onUndo: () => {
      useImageGeneratorStore.getState().setPreset(item.source.input.presetId)
    },
  })

  closeViewers()
}

/**
 * Resubmits the item input as a new grace record, with a fresh estimate.
 * A second confirm while the first request is in flight is ignored.
 */
export async function regenerateItem(item: HistoryItem): Promise<void> {
  const key = item.source.id

  if (inFlightRegenerates.has(key)) {
    return
  }

  inFlightRegenerates.add(key)

  try {
    if (isVideoItem(item)) {
      await regenerateVideo(item)

      return
    }

    await regenerateImage(item)
  } catch (error) {
    toastError(error)
  } finally {
    inFlightRegenerates.delete(key)
  }
}
