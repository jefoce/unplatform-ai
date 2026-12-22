import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes, gbText } from '@/core/mlx/memory'
import { isEnlargedSize, modelPresetOf, pixelLimitOf } from '@/core/mlx/model-options'
import { MLX_VIDEO_SECONDS } from '@/core/mlx/sizes'
import {
  megapixelText,
  type MlxSize,
  type MlxUserPreset,
  MlxUserPresetSchema,
  snapSide,
  userPresetIssue,
} from '@/core/mlx/user-preset'

const ID_CHARS = 8

const START_SIZES = {
  image: { width: 1024, height: 1024 },
  video: { width: 832, height: 448 },
  audio: { width: 0, height: 0 },
}

export function newMlxPreset(model: MlxModelView): MlxUserPreset {
  return {
    id: crypto.randomUUID().replaceAll('-', '').slice(0, ID_CHARS),
    name: `${model.name} preset`,
    size: startSizeOf(model),
    steps: null,
    guidance: null,
  }
}

export function startSizeOf(model: MlxModelView): MlxSize {
  return START_SIZES[model.kind]
}

/** Sides move to the nearest value the model accepts. */
export function snappedPreset(preset: MlxUserPreset, model: MlxModelView): MlxUserPreset {
  if (isNil(preset.size)) {
    return preset
  }

  const { width, height } = preset.size

  return {
    ...preset,
    size: { width: snapSide(width, model.kind), height: snapSide(height, model.kind) },
  }
}

/** Why the preset cannot be saved, or null. */
export function presetError(preset: MlxUserPreset, model: MlxModelView): string | null {
  const parsed = MlxUserPresetSchema.safeParse(preset)

  if (parsed.success) {
    return userPresetIssue(preset, model.base)
  }

  const issue = parsed.error.issues[0]

  return `${String(issue?.path.at(-1) ?? 'Preset')}: ${issue?.message ?? 'not valid'}`
}

interface PresetMemory {
  text: string
  isTooMuch: boolean
}

interface PresetMemoryParams {
  preset: MlxUserPreset
  model: MlxModelView
  limitBytes: number
}

/** Memory one run of an exact size takes, next to what this Mac can give. */
export function presetMemory(params: PresetMemoryParams): PresetMemory | null {
  const { preset, model, limitBytes } = params

  if (isNil(preset.size)) {
    return null
  }

  const isVideo = model.kind === 'video'
  const seconds = isVideo ? MLX_VIDEO_SECONDS.default : null

  const bytes = estimateMlxMemoryBytes({
    ...preset.size,
    kind: model.kind,
    weightsBytes: model.bytesTotal,
    seconds,
    isEnlarged: isEnlargedSize(model.base, preset.size.width * preset.size.height),
  })

  const length = isVideo ? ` for ${MLX_VIDEO_SECONDS.default} seconds` : ''
  const isTooMuch = bytes > limitBytes
  let text = `A run takes about ${gbText(bytes)} of memory${length}.`

  if (isTooMuch) {
    text = `${text} This Mac can give ${gbText(limitBytes)}, so it will use swap: slow, and it wears the SSD.`
  }

  return { text, isTooMuch }
}

/** The documented maximum of a model, or that there is none. */
export function maxSizeText(base: string): string {
  const preset = modelPresetOf(base)

  if (isNil(preset?.maxPixels)) {
    return 'The maker gives no maximum size. Large sizes may look bad.'
  }

  const text = `This model draws up to ${megapixelText(preset.maxPixels)} megapixels.`

  if (preset.canEnlarge) {
    return `${text} Larger sizes are enlarged from that, up to ${megapixelText(pixelLimitOf(preset))}.`
  }

  return text
}
