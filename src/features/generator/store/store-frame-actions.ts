'use client'

import { isNil } from 'lodash-es'

import { clampDuration } from '@/core/normalize-input'
import { getPreset } from '@/core/presets'
import type { UploadItem } from '@/core/schemas/upload-item'

import type { GeneratorSetState, GeneratorState } from './store-state'

type FrameActions = Pick<GeneratorState, 'setFrame' | 'setEditSource' | 'setAudioTrack'>

/** Whole seconds that hold the track, or the length already chosen when it is not known. */
function trackDuration(upload: UploadItem, state: GeneratorState): number {
  if (isNil(upload.durationSec)) {
    return state.duration
  }

  const preset = getPreset(state.presetId)
  const value = Math.ceil(upload.durationSec)

  return clampDuration({ value, preset, limit: preset.duration.max })
}

/** Frame slot attach and clear actions, kept out of the store creator. */
export function createFrameActions(set: GeneratorSetState): FrameActions {
  return {
    setEditSource: (upload) => {
      set((state) => {
        if (isNil(upload)) {
          return { editSource: null }
        }

        return {
          editSource: upload.id,
          uploadsById: { ...state.uploadsById, [upload.id]: upload },
        }
      })
    },
    setFrame: (slot, upload) => {
      set((state) => {
        const preset = getPreset(state.presetId)
        const frames = { ...state.frames, [slot]: upload?.id ?? null }
        const shouldClearStart = slot === 'start' && !upload

        if (shouldClearStart) {
          frames.end = null
        }

        let uploadsById = state.uploadsById

        if (upload) {
          uploadsById = { ...state.uploadsById, [upload.id]: upload }
        }

        const isAspectRatio = shouldClearStart && state.aspectRatio === 'auto'

        const aspectRatio = isAspectRatio ? preset.defaultAspectRatio : state.aspectRatio

        return { frames, uploadsById, aspectRatio }
      })
    },
    setAudioTrack: (upload) => {
      set((state) => {
        if (isNil(upload)) {
          return { frames: { ...state.frames, audio: null } }
        }

        return {
          frames: { ...state.frames, audio: upload.id },
          uploadsById: { ...state.uploadsById, [upload.id]: upload },
          duration: trackDuration(upload, state),
        }
      })
    },
  }
}
