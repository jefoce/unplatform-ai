import { clamp, isNil } from 'lodash-es'

import { durationLimitFor } from './duration-limits'
import { MEDIA_KINDS } from './media/media-types'
import { aspectAllowed } from './media/output-size'
import { normalizeFrames } from './normalize-frames'
import { minDuration } from './presets'
import type { AspectChoice, VideoPreset, VideoQuality } from './presets/video/types'
import { trimReferences } from './trim-references'
import {
  type NormalizedInput,
  normalizeEdit,
  type NormalizeForPresetParams,
} from './video-edit/normalize-edit'

interface ClampDurationParams {
  value: number
  preset: VideoPreset
  limit: number
}

/** Round to a whole second and clamp inside the reference limit. */
export const clampDuration = (params: ClampDurationParams): number => {
  const { value, preset, limit } = params
  const min = minDuration(preset)
  const rounded = clamp(Math.round(value), min, limit)
  const step = preset.duration.step

  if (isNil(step)) {
    return rounded
  }

  const snapped = min + Math.round((rounded - min) / step) * step

  return clamp(snapped, min, limit)
}

interface NormalizeAspectParams {
  aspect: AspectChoice
  preset: VideoPreset
  resolution: string
}

function normalizeAspect(params: NormalizeAspectParams): AspectChoice {
  const { aspect, preset, resolution } = params

  if (aspect === 'auto') {
    if (preset.autoAspectWithFrames) {
      return 'auto'
    }

    return preset.defaultAspectRatio
  }

  if (aspectAllowed({ preset, resolution, aspect })) {
    return aspect
  }

  return preset.defaultAspectRatio
}

interface NormalizeQualityParams {
  value: VideoQuality | null
  preset: VideoPreset
  notes: string[]
}

function normalizeQuality(params: NormalizeQualityParams): VideoQuality | null {
  const { value, preset, notes } = params

  if (isNil(preset.qualities)) {
    if (!isNil(value)) {
      notes.push(`Quality not supported by ${preset.title}`)
    }

    return null
  }

  if (!isNil(value) && preset.qualities.includes(value)) {
    return value
  }

  const fallback = preset.defaultQuality

  if (!isNil(value)) {
    if (isNil(fallback)) {
      notes.push(`Quality not supported by ${preset.title}`)
    } else {
      notes.push(`Quality set to ${fallback}`)
    }
  }

  return fallback
}

interface NormalizeSeedParams {
  seed: number | null
  preset: VideoPreset
  notes: string[]
}

function normalizeSeed(params: NormalizeSeedParams): number | null {
  const { seed, preset, notes } = params

  if (preset.seed || isNil(seed)) {
    return seed
  }

  notes.push('Seed removed')

  return null
}

interface NormalizeAudioParams {
  isAudio: boolean
  preset: VideoPreset
  notes: string[]
}

function normalizeAudio(params: NormalizeAudioParams): boolean {
  const { isAudio, preset, notes } = params

  if (!preset.audio.supported) {
    if (isAudio) {
      notes.push(`Audio not supported by ${preset.title}`)
    }

    return false
  }

  if (preset.audio.canDisable) {
    return isAudio
  }

  if (!isAudio) {
    notes.push(`Audio is always on for ${preset.title}`)
  }

  return true
}

const referencesDisabled = (preset: VideoPreset): boolean => {
  return MEDIA_KINDS.every((kind) => {
    return preset.references[kind] === 0
  })
}

/** Fit a draft input to a preset without mutating it. Notes list every change. */
export function normalizeForPreset(params: NormalizeForPresetParams): NormalizedInput {
  const { input, preset, uploads = {} } = params

  if (input.tab === 'edit') {
    return normalizeEdit(params)
  }

  const notes: string[] = []
  let tab = input.tab
  let references = input.references

  if (referencesDisabled(preset)) {
    if (tab === 'references') {
      tab = 'frames'
      notes.push(`References not supported by ${preset.title}`)
    }
  } else {
    const trimmed = trimReferences({ ids: input.references, preset, uploads })

    references = trimmed.references
    notes.push(...trimmed.notes)
  }

  let activeReferences: string[] = []

  if (tab === 'references') {
    activeReferences = references
  }

  const limit = durationLimitFor({ references: activeReferences, uploads, preset })
  const duration = clampDuration({ value: input.duration, preset, limit })

  if (duration !== input.duration) {
    notes.push(`Duration set to ${duration}s`)
  }

  let resolution = input.resolution

  if (!preset.resolutions.includes(resolution)) {
    resolution = preset.defaultResolution
    notes.push(`Resolution set to ${resolution}`)
  }

  const aspectRatio = normalizeAspect({ aspect: input.aspectRatio, preset, resolution })

  if (aspectRatio !== input.aspectRatio && input.aspectRatio !== 'auto') {
    notes.push(`Aspect set to ${aspectRatio}`)
  }

  const hasAudio = normalizeAudio({ isAudio: input.audio, preset, notes })
  const quality = normalizeQuality({ value: input.quality, preset, notes })
  const seed = normalizeSeed({ seed: input.seed, preset, notes })

  return {
    input: {
      ...input,
      presetId: preset.id,
      tab,
      duration,
      resolution,
      aspectRatio,
      quality,
      audio: hasAudio,
      frames: normalizeFrames({ frames: input.frames, preset, notes }),
      references,
      seed,
    },
    notes,
  }
}
