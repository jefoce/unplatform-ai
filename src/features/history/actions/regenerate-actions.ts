import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { inputForSubmit } from '@/core/normalize-input'
import { findPreset } from '@/core/presets'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset } from '@/core/presets/image'
import { resolveReuseModel } from '@/core/presets/model-successors'
import { reuseModelNotice } from '@/core/presets/reuse-notice'
import type { GenerationInput } from '@/core/schemas/generation-record'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { refreshCredits } from '@/lib/api/credits'
import { createGeneration } from '@/lib/api/generations'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { createImage } from '@/lib/api/images'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { reuseImagePrompt } from './image-actions'
import { rerunRecord } from './record-actions'
import { showReuseSwap } from './reuse-swap'

interface ReusedInput<T> {
  input: T
  notice: string | null
}

function reuseVideoInput(input: GenerationInput): ReusedInput<GenerationInput> {
  const resolved = resolveReuseModel({
    kind: 'video',
    modelId: input.presetId,
    options: {
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      duration: input.duration,
      audio: input.audio,
    },
  })

  return {
    input: {
      ...input,
      presetId: resolved.presetId,
      aspectRatio: resolved.options.aspectRatio,
      resolution: resolved.options.resolution,
      duration: resolved.options.duration,
      audio: resolved.options.audio,
    },
    notice: reuseModelNotice(resolved, input.presetId),
  }
}

function reuseImageInput(input: ImageGenerationInput): ReusedInput<ImageGenerationInput> {
  const resolved = resolveReuseModel({
    kind: 'image',
    modelId: input.presetId,
    options: {
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      quality: input.quality,
      background: input.background,
      complexity: input.complexity ?? null,
    },
  })

  return {
    input: {
      ...input,
      presetId: resolved.presetId,
      aspectRatio: resolved.options.aspectRatio,
      resolution: resolved.options.resolution,
      quality: resolved.options.quality,
      background: resolved.options.background,
      complexity: resolved.options.complexity,
    },
    notice: reuseModelNotice(resolved, input.presetId),
  }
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
  onUndo: () => void
}

function toastReuse(params: ReuseToastParams): void {
  const { notice, fallback, draftKey, onUndo } = params

  if (isNil(notice)) {
    toast.success(fallback)

    return
  }

  showReuseSwap({ draftKey, message: notice, onUndo })
}

/**
 * Resubmits the item input as a new grace record, with a fresh estimate.
 */
export async function regenerateItem(item: HistoryItem): Promise<void> {
  try {
    if (isVideoItem(item)) {
      const presetId = item.source.input.presetId

      if (isCustomPresetId(presetId) && isNil(findPreset(presetId))) {
        await rerunRecord(item.source)

        return
      }

      const reused = reuseVideoInput(item.source.input)

      await createGeneration(inputForSubmit(reused.input), newIdempotencyKey())
      await Promise.all([refreshHistoryFeeds(), refreshCredits(true)])

      toastReuse({
        notice: reused.notice,
        fallback: 'Generation starts in 10s',
        draftKey: 'video',
        onUndo: () => {
          useGeneratorStore.getState().setPreset(item.source.input.presetId)
        },
      })

      return
    }

    if (
      isCustomPresetId(item.source.input.presetId) &&
      isNil(findImagePreset(item.source.input.presetId))
    ) {
      await reuseImagePrompt(item)

      return
    }

    const reused = reuseImageInput(item.source.input)
    let input = reused.input

    if (item.source.seedLocked === false) {
      input = { ...input, seed: null }
    }

    await createImage(input, newIdempotencyKey())
    await Promise.all([refreshImages(), refreshCredits(true)])

    toastReuse({
      notice: reused.notice,
      fallback: generatingMessage(item.source.input.count),
      draftKey: 'image',
      onUndo: () => {
        useImageGeneratorStore.getState().setPreset(item.source.input.presetId)
      },
    })
  } catch (error) {
    toastError(error)
  }
}
