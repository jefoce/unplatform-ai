import { isNil, pick } from 'lodash-es'

import type { UpaiCapabilities, UpaiModel, UpaiReferenceCounts } from '../protocol/upai'
import { referenceSpecOf, twoSizeAddOnOf } from './add-ons'
import type { MlxInstalledModel } from './installed-model'
import { modelPresetOf } from './model-options'
import { modelSizes } from './model-variant'
import { MLX_PROMPT_MAX_CHARS } from './run-limits'
import { TWO_SIZE_RESOLUTION } from './two-sizes'

const REFERENCE_MAX_BYTES = 50 * 1024 * 1024
const VIDEO_FPS = 24

const DEFAULT_IMAGE_RESOLUTION = '1K'
const DEFAULT_ASPECTS = { image: '1:1', video: '16:9' } as const

const NO_REFERENCES: UpaiReferenceCounts = {
  image: { max: 0, required: 0 },
  video: { max: 0, required: 0 },
  audio: { max: 0, required: 0 },
}

function startResolutionOf(model: MlxInstalledModel, loras: readonly MlxInstalledModel[]): string {
  // The tested setup works at one size only, so a new clip starts there.
  if (model.settings.isTwoSize === true && !isNil(twoSizeAddOnOf({ model, installed: loras }))) {
    return TWO_SIZE_RESOLUTION
  }

  return modelPresetOf(model.base)?.video?.defaultResolution ?? DEFAULT_IMAGE_RESOLUTION
}

/** One picker entry in `upai/1`. `loras` are the installed ones made for this model. */
export function upaiModelOf(
  model: MlxInstalledModel,
  loras: readonly MlxInstalledModel[] = [],
): UpaiModel {
  const kind = model.kind === 'video' ? 'video' : 'image'

  return {
    id: model.id,
    name: model.name,
    description: `${model.repoId} on this Mac`,
    kind,
    status: 'ready',
    status_reason: null,
    updated_at: model.installedAt ?? model.addedAt,
    pricing: { per_run_usd: 0 },
    icon: model.icon,
    capabilities: capabilitiesOf(model, loras),
  }
}

function capabilitiesOf(
  model: MlxInstalledModel,
  loras: readonly MlxInstalledModel[],
): UpaiCapabilities {
  const kind = model.kind === 'video' ? 'video' : 'image'
  const sizes = modelSizes(model)
  const [firstTier = {}] = Object.values(sizes)
  const resolutions = Object.keys(sizes)
  const aspects = Object.keys(firstTier)

  const shared: UpaiCapabilities = {
    prompt: {
      required: true,
      max_chars: MLX_PROMPT_MAX_CHARS,
      reference_label: modelPresetOf(model.base)?.referenceLabel ?? null,
    },
    negative_prompt: false,
    references: referencesOf(model, loras),
    resolutions,
    default_resolution: preferred(resolutions, startResolutionOf(model, loras)),
    aspect_ratios: aspects,
    default_aspect_ratio: preferred(aspects, DEFAULT_ASPECTS[kind]),
    sizes,
    seed: true,
    reference_limits: {
      image: { max_bytes: REFERENCE_MAX_BYTES, formats: ['png', 'jpeg', 'webp'] },
    },
    presets: model.presets.map((preset) => {
      return pick(preset, ['id', 'name', 'resolution', 'loras'])
    }),
  }

  // Absent for a model without LoRA support, so the tab shows no picker.
  if (modelPresetOf(model.base)?.hasLoras === true) {
    // An add-on with a role of its own is switched on in the model's settings instead.
    const plain = loras.filter((lora) => {
      return isNil(lora.lora?.role)
    })

    shared.loras = plain.map((lora) => {
      return { id: lora.id, name: lora.name, trigger: lora.lora?.trigger ?? null }
    })
  }

  const video = modelPresetOf(model.base)?.video

  if (kind === 'image' || isNil(video)) {
    return shared
  }

  return {
    ...shared,
    frames: {
      start: true,
      end: video.hasEndFrame,
      start_required: false,
      end_required: false,
      audio: video.hasAudioTrack,
    },
    duration: { ...video.seconds },
    fps: VIDEO_FPS,
    audio_output: true,
  }
}

/** LoRAs made for the same original model. */
export function lorasFor(
  model: MlxInstalledModel,
  installed: readonly MlxInstalledModel[],
): MlxInstalledModel[] {
  return installed.filter((item) => {
    return item.lora?.base.toLowerCase() === model.base.toLowerCase() && !isNil(item.installedAt)
  })
}

function referencesOf(
  model: MlxInstalledModel,
  loras: readonly MlxInstalledModel[],
): UpaiReferenceCounts {
  const spec = referenceSpecOf(model, loras)

  if (!isNil(spec)) {
    return spec.counts
  }

  const preset = modelPresetOf(model.base)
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
