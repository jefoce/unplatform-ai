import { clamp, isNil } from 'lodash-es'

import type { UploadsById } from './api/uploads'
import { durationLimitFor } from './duration-limits'
import { isNonEmptyString } from './guards'
import { MEDIA_KINDS, type MediaKindCounts } from './media/media-types'
import { aspectAllowed } from './media/output-size'
import { minDuration } from './presets'
import type { AspectChoice, VideoPreset, VideoQuality } from './presets/video/types'
import type { GenerationInput } from './schemas/generation-record'
import type { FrameSlots } from './types'

/** Drop media belonging to the inactive tab. Returns a new object. */
export function inputForSubmit(input: GenerationInput): GenerationInput {
  if (input.tab !== 'frames') {
    return { ...input, frames: { start: null, end: null } }
  }

  const hasStart = isNonEmptyString(input.frames.start)
  const end = hasStart ? input.frames.end : null

  return { ...input, references: [], frames: { start: input.frames.start, end } }
}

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

interface NormalizeFramesParams {
  frames: FrameSlots
  preset: VideoPreset
  notes: string[]
}

function normalizeFrames(params: NormalizeFramesParams): FrameSlots {
  const { frames, preset, notes } = params
  const hasStart = isNonEmptyString(frames.start)
  const hasEnd = isNonEmptyString(frames.end)

  if (!preset.frames.start) {
    if (hasStart || hasEnd) {
      notes.push(`Frames not supported by ${preset.title}`)
    }

    return { start: null, end: null }
  }

  if (!hasStart) {
    if (hasEnd) {
      notes.push('End frame removed without a start frame')
    }

    return { start: null, end: null }
  }

  if (!preset.frames.end) {
    if (hasEnd) {
      notes.push(`End frame not supported by ${preset.title}`)
    }

    return { start: frames.start, end: null }
  }

  if (!hasEnd) {
    return { start: frames.start, end: null }
  }

  return { start: frames.start, end: frames.end }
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

interface TrimReferencesParams {
  ids: string[]
  preset: VideoPreset
  uploads: UploadsById
}

interface TrimReferencesResult {
  references: string[]
  notes: string[]
}

/** Keep references in order, dropping any past the per-kind limit. */
function trimReferences(params: TrimReferencesParams): TrimReferencesResult {
  const { ids, preset, uploads } = params
  const counts: MediaKindCounts = { image: 0, video: 0, audio: 0 }
  const removed: MediaKindCounts = { image: 0, video: 0, audio: 0 }

  const references = ids.filter((id) => {
    const kind = uploads[id]?.kind

    if (isNil(kind)) {
      return true
    } // unknown until uploads load, decided later

    if (kind === 'unknown') {
      return true
    }

    if (counts[kind] < preset.references[kind]) {
      counts[kind] += 1

      return true
    }

    removed[kind] += 1

    return false
  })

  const notes = MEDIA_KINDS.filter((kind) => {
    return removed[kind] > 0
  }).map((kind) => {
    const count = removed[kind]
    const suffix = count === 1 ? '' : 's'

    return `Removed ${count} ${kind} reference${suffix}`
  })

  return { references, notes }
}

interface NormalizeForPresetParams {
  input: GenerationInput
  preset: VideoPreset
  uploads?: UploadsById
}

interface NormalizedInput {
  input: GenerationInput
  notes: string[]
}

/** Fit a draft input to a preset without mutating it. Notes list every change. */
export function normalizeForPreset(params: NormalizeForPresetParams): NormalizedInput {
  const { input, preset, uploads = {} } = params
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
