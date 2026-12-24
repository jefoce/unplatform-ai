import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes, gbText, isH3Base } from '@/core/mlx/memory'
import { isEnlargedSize, modelPresetOf, pixelLimitOf } from '@/core/mlx/model-options'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import type { MlxRunShape } from '@/core/mlx/run-shape'
import { canStreamRun, fitRunShape } from '@/core/mlx/streaming'
import {
  megapixelText,
  type MlxSize,
  type MlxUserPreset,
  MlxUserPresetSchema,
  userPresetIssue,
} from '@/core/mlx/user-preset'

const ID_CHARS = 8

const START_SIZES = {
  image: { width: 1920, height: 1088 },
  video: { width: 1024, height: 576 },
  audio: { width: 0, height: 0 },
}

export function newMlxPreset(model: MlxModelView): MlxUserPreset {
  return {
    ...NO_SETTINGS,
    id: crypto.randomUUID().replaceAll('-', '').slice(0, ID_CHARS),
    name: `Preset ${model.presets.length + 1}`,
    resolution: null,
    loras: [],
  }
}

export function startSizeOf(model: MlxModelView): MlxSize {
  return START_SIZES[model.kind]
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

interface SizeMemoryParams {
  size: MlxSize
  model: MlxModelView
  limitBytes: number
}

interface SizeMemory {
  text: string
  isTooMuch: boolean
}

/** Memory one run of this size takes, next to the limit. Only a run knows what is free. */
export function sizeMemory(params: SizeMemoryParams): SizeMemory {
  const { size, model, limitBytes } = params
  const seconds = modelPresetOf(model.base)?.video?.seconds.default ?? null

  const shape: MlxRunShape = {
    ...size,
    kind: model.kind,
    base: model.base,
    weightsBytes: model.bytesTotal,
    seconds,
    hasReferences: false,
    adapterBytes: 0,
    decoder: model.settings.decoder,
    isEnlarged: isEnlargedSize(model.base, size.width * size.height),
    isH3: isH3Base(model.base),
    isStreamed: false,
  }

  const { base, loadBits, isUnverified } = model
  const canStream = canStreamRun({ base, loadBits, isUnverified, hasReferenceModel: false })
  const fitted = fitRunShape({ shape, budgetBytes: limitBytes, canStream })
  const bytes = estimateMlxMemoryBytes(fitted)

  const isImage = isNil(seconds)
  const length = isImage ? '' : ` for ${seconds} seconds`
  const isTooMuch = bytes > limitBytes
  let text = `A run takes about ${gbText(bytes)} of memory${length}.`

  if (fitted.isStreamed) {
    text = `${text} The model is larger, so it is read from the SSD while it runs.`
  }

  if (isTooMuch) {
    text = `${text} That is above your memory limit of ${gbText(limitBytes)}, so the app asks before it runs.`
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
