import { isNil } from 'lodash-es'

import type { BillingModel } from '../../../pricing/types'
import type { Dict } from '../../../utility-types'
import { perSecondPricing } from '../../common/pricing'
import type { PresetReferenceLimits } from '../../common/reference-limits'
import type { PresetDuration, PresetReferences, VideoPreset } from '../types'
import { WAN_ERRORS } from './errors'

const WAN_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: true,
    usesQuality: false,
    usesAudio: false,
    usesVideoInput: false,
  },
  inputVideo: { billable: 'input_video', unit: 'second' },
} satisfies BillingModel

const REFERENCES = {
  image: 10,
  video: 5,
  audio: 5,
  videoTotalSec: 15,
  audioTotalSec: 15,
  videoMinSec: 1,
  videoMaxSec: 15,
  audioMinSec: 1,
  audioMaxSec: 15,
} as const

const LIMITS = {
  image: {
    minSidePx: 240,
    maxSidePx: 8000,
    maxAspect: 8,
    maxBytes: 20 * 1024 * 1024,
    alpha: false,
  },
  video: {
    formats: ['mp4', 'mov'],
    minSidePx: 240,
    maxSidePx: 4096,
    maxAspect: 8,
    maxBytes: 100 * 1024 * 1024,
  },
  audio: { formats: ['wav', 'mp3'], maxBytes: 15 * 1024 * 1024 },
} as const

/** Shared Wan settings. A model file adds identity and pricing only. */
const WAN_FAMILY = {
  family: 'wan',
  icon: 'sparkles',
  // Any integer 2-30. With a video input, input plus output must stay within 30 s.
  // Source: https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-api-reference
  // OpenRouter supported_durations lists every integer in the range. Options are quick picks.
  duration: { min: 2, max: 30, default: 5, options: [2, 5, 10, 15, 20, 30] },
  aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
  defaultAspectRatio: '16:9',
  autoAspectWithFrames: true,
  promptOptional: false,
  resolutions: ['480p', '720p', '1080p'],
  defaultResolution: '1080p',
  qualities: null,
  defaultQuality: null,
  audio: { supported: true, default: true, canDisable: true },
  frames: { start: true, end: true },
  references: REFERENCES,
  referenceLimits: LIMITS,
  maxInputPlusOutputSec: 30,
  promptMaxChars: 20000,
  seed: true,
  refLabel: '{Kind} {n}',
  errors: WAN_ERRORS,
} as const satisfies Partial<VideoPreset>

interface WanPresetParams {
  id: string
  title: string
  modelId: string
  fallback: Dict<number>
  deprecated?: boolean
  replacedBy?: string
  references?: PresetReferences
  referenceLimits?: PresetReferenceLimits
  duration?: PresetDuration
}

export function wanPreset(params: WanPresetParams): VideoPreset {
  const isDeprecated = params.deprecated === true
  const preset = wanPresetBody(params)

  if (!isDeprecated) {
    return preset
  }

  return { ...preset, deprecated: true, replacedBy: params.replacedBy }
}

function wanPresetBody(params: WanPresetParams): VideoPreset {
  const { id, title, modelId, fallback } = params

  const preset: VideoPreset = {
    ...WAN_FAMILY,
    id,
    title,
    bindings: [
      {
        provider: 'openrouter',
        modelId,
        // Alibaba bills input plus output seconds when a video reference is sent,
        // both at the output-resolution rate.
        // Source: https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-api-reference
        // Real-key check 2026-10-23: 5 s 480p output plus a 2 s reference gave
        // estimate 0.2975 and actual usage.cost 0.2975. Factor stays 1.
        pricing: perSecondPricing(fallback, {
          referenceVideoFactor: 1,
          billing: WAN_BILLING,
        }),
        transport: { image: 'base64', video: 'url', audio: 'url' },
      },
    ],
  }

  if (!isNil(params.references)) {
    preset.references = params.references
  }

  if (!isNil(params.referenceLimits)) {
    preset.referenceLimits = params.referenceLimits
  }

  if (!isNil(params.duration)) {
    preset.duration = params.duration
  }

  return preset
}
