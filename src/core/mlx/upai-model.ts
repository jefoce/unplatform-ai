import { mapValues } from 'lodash-es'

import type { UpaiModel, UpaiSizeMap } from '../protocol/upai'
import type { MlxInstalledModel } from './installed-model'
import { modelOptionsOf } from './model-options'

const PROMPT_MAX_CHARS = 4000
const REFERENCE_MAX_BYTES = 50 * 1024 * 1024

/** Width and height per aspect, multiples of 32 near one megapixel. */
const ASPECTS_1K = {
  '1:1': '1024x1024',
  '16:9': '1344x768',
  '9:16': '768x1344',
  '4:3': '1152x864',
  '3:4': '864x1152',
  '3:2': '1216x832',
  '2:3': '832x1216',
} as const

const SIZES: UpaiSizeMap = {
  '512p': mapValues(ASPECTS_1K, halfSize),
  '1K': { ...ASPECTS_1K },
}

function halfSize(size: string): string {
  return size
    .split('x')
    .map((side) => {
      return String(Math.round(Number(side) / 64) * 32)
    })
    .join('x')
}

/** One installed model as the picker's `upai/1` entry. */
export function upaiModelOf(model: MlxInstalledModel): UpaiModel {
  const options = modelOptionsOf(model.base)
  const referenceMax = options?.referenceMax ?? 0
  const required = options?.needsReference === true ? 1 : 0

  return {
    id: model.id,
    name: model.name,
    description: `${model.repoId} on this Mac`,
    kind: 'image',
    status: 'ready',
    status_reason: null,
    updated_at: model.installedAt ?? model.addedAt,
    pricing: { per_run_usd: 0 },
    icon: model.icon,
    capabilities: {
      prompt: { required: true, max_chars: PROMPT_MAX_CHARS },
      negative_prompt: false,
      references: {
        image: { max: referenceMax, required },
        video: { max: 0, required: 0 },
        audio: { max: 0, required: 0 },
      },
      resolutions: Object.keys(SIZES),
      default_resolution: '1K',
      aspect_ratios: Object.keys(ASPECTS_1K),
      default_aspect_ratio: '1:1',
      sizes: SIZES,
      seed: true,
      reference_limits: {
        image: { max_bytes: REFERENCE_MAX_BYTES, formats: ['png', 'jpeg', 'webp'] },
      },
    },
  }
}

export interface MlxImageSize {
  width: number
  height: number
}

/** Null for a pair the model did not offer. */
export function mlxImageSize(resolution: string, aspectRatio: string): MlxImageSize | null {
  const [width = 0, height = 0] = (SIZES[resolution]?.[aspectRatio] ?? '').split('x').map(Number)

  if (width <= 0 || height <= 0) {
    return null
  }

  return { width, height }
}
