import 'server-only'

import { EDIT_ONLY_VIDEO_PRESETS, VIDEO_PRESETS } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { VideoPreset } from '@/core/presets/video/types'

import type { ProviderModel, ProviderModelList } from '../types'

/** Static capabilities of every video preset, no provider call. */
export async function listModels(): Promise<ProviderModelList> {
  const presets = [...VIDEO_PRESETS, ...EDIT_ONLY_VIDEO_PRESETS]

  return { models: presets.map(staticModel), isFresh: true }
}

function staticModel(preset: VideoPreset): ProviderModel {
  return {
    modelId: primaryBinding(preset).modelId,
    durations: preset.duration.options ?? allDurations(preset),
    resolutions: preset.resolutions,
    aspectRatios: preset.aspectRatios,
    frameImages: frameImages(preset),
    generatesAudio: preset.audio.supported,
    hasSeed: preset.seed,
    tasks: tasksOf(preset),
  }
}

/**
 * A model that edits without naming the task lists none, as in the real catalog.
 */
function tasksOf(preset: VideoPreset): string[] | null {
  if (preset.edit?.task !== 'edit') {
    return null
  }

  return ['generate', 'edit']
}

function allDurations(preset: VideoPreset): number[] {
  const { min, max } = preset.duration

  return Array.from({ length: max - min + 1 }, (_, index) => {
    return min + index
  })
}

function frameImages(preset: VideoPreset): readonly string[] | null {
  if (!preset.frames.start) {
    return null
  }

  if (!preset.frames.end) {
    return ['first_frame']
  }

  return ['first_frame', 'last_frame']
}
