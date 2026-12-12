import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { inputForSubmit } from '@/core/normalize-input'
import { findPreset } from '@/core/presets'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset } from '@/core/presets/image'
import { reuseInputFor } from '@/core/presets/reuse-input'
import { reuseModelNotice } from '@/core/presets/reuse-notice'
import { useGeneratorStore } from '@/features/generator/store/store'
import { watchMaskRun } from '@/features/image-generator/mask-runs'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { showReuseSwap } from '@/features/shared/reuse-swap'
import { closeViewers } from '@/features/viewers/close-viewers'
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
      const presetId = item.source.input.presetId

      if (isCustomPresetId(presetId) && isNil(findPreset(presetId))) {
        await rerunRecord(item.source)
        closeViewers()

        return
      }

      const reused = reuseInputFor(item.source.input)

      await createGeneration(inputForSubmit(reused.input), newIdempotencyKey())
      await Promise.all([refreshHistoryFeeds(), refreshCredits(true)])

      toastReuse({
        notice: reuseModelNotice(reused.result, item.source.input.presetId),
        fallback: 'Generation starts in 10s',
        draftKey: 'video',
        presetId: reused.result.presetId,
        onUndo: () => {
          useGeneratorStore.getState().setPreset(item.source.input.presetId)
        },
      })

      closeViewers()

      return
    }

    if (
      isCustomPresetId(item.source.input.presetId) &&
      isNil(findImagePreset(item.source.input.presetId))
    ) {
      await reuseImagePrompt(item)

      return
    }

    const reused = reuseInputFor(item.source.input)
    let input = reused.input

    if (item.source.seedLocked === false) {
      input = { ...input, seed: null }
    }

    const created = await createImage(input, newIdempotencyKey())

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
  } catch (error) {
    toastError(error)
  } finally {
    inFlightRegenerates.delete(key)
  }
}
