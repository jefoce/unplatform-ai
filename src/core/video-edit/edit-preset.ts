import { isNil } from 'lodash-es'

import type { VideoEdit } from '../presets/video/edit'
import type { VideoPreset } from '../presets/video/types'
import type { GeneratorTab } from '../schemas/generation-record'

/**
 * Preset as one mode sees it. An edit takes its clip from the slot, so only the images the
 * model accepts next to the clip count as references.
 */
export function presetForTab(preset: VideoPreset, tab: GeneratorTab): VideoPreset {
  if (tab !== 'edit') {
    return preset
  }

  const image = preset.edit?.images ?? 0

  return {
    ...preset,
    references: { ...preset.references, image, video: 0, audio: 0 },
  }
}

/**
 * Clip lengths the model edits, as the picker shows them.
 */
export function editLengthText(edit: VideoEdit): string {
  return `${Math.ceil(edit.clip.minSec)}-${Math.floor(edit.clip.maxSec)}s`
}

/**
 * True when the model edits videos and takes images next to the clip.
 */
export function takesEditImages(preset: VideoPreset): boolean {
  return !isNil(preset.edit) && preset.edit.images > 0
}
