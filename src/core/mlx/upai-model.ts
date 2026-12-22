import { isNil } from 'lodash-es'

import type { UpaiCapabilities, UpaiModel, UpaiReferenceCounts } from '../protocol/upai'
import { modelPresetOf } from './model-options'
import { type MlxVariant, variantIdOf, variantSizes } from './model-variant'
import { MLX_VIDEO_SECONDS } from './sizes'

const PROMPT_MAX_CHARS = 4000
const REFERENCE_MAX_BYTES = 50 * 1024 * 1024
const VIDEO_FPS = 24

const DEFAULT_RESOLUTIONS = { image: '1K', video: '480p' } as const
const DEFAULT_ASPECTS = { image: '1:1', video: '16:9' } as const

const NO_REFERENCES: UpaiReferenceCounts = {
  image: { max: 0, required: 0 },
  video: { max: 0, required: 0 },
  audio: { max: 0, required: 0 },
}

/** One picker entry in `upai/1`. */
export function upaiModelOf(variant: MlxVariant): UpaiModel {
  const { model, preset } = variant
  const kind = model.kind === 'video' ? 'video' : 'image'
  let description = `${model.repoId} on this Mac`

  if (!isNil(preset)) {
    description = `Your preset for ${model.name}, on this Mac`
  }

  return {
    id: variantIdOf(variant),
    name: preset?.name ?? model.name,
    description,
    kind,
    status: 'ready',
    status_reason: null,
    updated_at: model.installedAt ?? model.addedAt,
    pricing: { per_run_usd: 0 },
    icon: model.icon,
    capabilities: capabilitiesOf(variant),
  }
}

function capabilitiesOf(variant: MlxVariant): UpaiCapabilities {
  const { model } = variant
  const kind = model.kind === 'video' ? 'video' : 'image'
  const sizes = variantSizes(variant)
  const [firstTier = {}] = Object.values(sizes)
  const resolutions = Object.keys(sizes)
  const aspects = Object.keys(firstTier)

  const shared: UpaiCapabilities = {
    prompt: { required: true, max_chars: PROMPT_MAX_CHARS },
    negative_prompt: false,
    references: referencesOf(model.base),
    resolutions,
    default_resolution: preferred(resolutions, DEFAULT_RESOLUTIONS[kind]),
    aspect_ratios: aspects,
    default_aspect_ratio: preferred(aspects, DEFAULT_ASPECTS[kind]),
    sizes,
    seed: true,
    reference_limits: {
      image: { max_bytes: REFERENCE_MAX_BYTES, formats: ['png', 'jpeg', 'webp'] },
    },
  }

  if (kind === 'image') {
    return shared
  }

  return {
    ...shared,
    frames: { start: true, end: false, start_required: false, end_required: false },
    duration: MLX_VIDEO_SECONDS,
    fps: VIDEO_FPS,
    audio_output: true,
  }
}

function referencesOf(base: string): UpaiReferenceCounts {
  const preset = modelPresetOf(base)
  const required = preset?.needsReference === true ? 1 : 0

  return { ...NO_REFERENCES, image: { max: preset?.referenceMax ?? 0, required } }
}

/** The usual default, or the first one left. */
function preferred(values: readonly string[], usual: string): string {
  if (values.includes(usual)) {
    return usual
  }

  return values[0] ?? usual
}
