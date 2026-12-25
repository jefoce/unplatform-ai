import type { BillingModel } from '../../../pricing/types'
import { videoTokenPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { GEMINI_VIDEO_FAMILY } from './family'

// Google Gemini Omni video model. Audio is always on and up to 15 s, 360p to 4K.
// Rates come from the 2026-12-18 OpenRouter snapshot. The bare audio line is the
// 1080p price because the provider has no explicit 1080p key.
const GEMINI_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: true,
    usesQuality: false,
    usesAudio: true,
    usesVideoInput: false,
  },
} satisfies BillingModel

const PRICING = videoTokenPricing({
  fallback: {
    duration_seconds_with_audio: 0.104256,
    duration_seconds_with_audio_360p: 0.023172,
    duration_seconds_with_audio_720p: 0.069504,
    duration_seconds_with_audio_1080p: 0.104256,
    duration_seconds_with_audio_4k: 0.208512,
  },
  billing: GEMINI_BILLING,
  referenceVideoFactor: 1,
})

export const GEMINI_OMNI_12_FLASH: VideoPreset = {
  ...GEMINI_VIDEO_FAMILY,
  id: 'gemini-omni-1.2-flash',
  title: 'Gemini Omni 1.2 Flash',
  description: 'Google video model up to 15 s at 360p to 4K with native audio.',
  duration: { min: 3, max: 15, default: 5, options: [3, 5, 10, 15] },
  aspectRatios: ['16:9', '9:16'],
  defaultAspectRatio: '16:9',
  resolutions: ['360p', '720p', '1080p', '4K'],
  defaultResolution: '720p',
  refLabel: '{Kind} {n}',
  // Clips up to 15 s and up to 6 images: https://ai.google.dev/gemini-api/docs/omni.
  // A clip inside the request may be 47 MB, or 64 MB once encoded.
  // OpenRouter requires a duration for an uploaded clip:
  // https://openrouter.ai/docs/guides/overview/multimodal/video-generation (both read 2026-12-23).
  edit: {
    task: 'edit',
    isChecked: false,
    clip: { minSec: 3, maxSec: 15, maxBytes: 100 * 1024 * 1024, minSidePx: 240 },
    format: null,
    inlineMaxBytes: 47 * 1024 * 1024,
    images: 6,
    hasResolution: true,
    hasSeed: true,
    sendsDuration: true,
    billsInput: false,
    billsWholeSeconds: false,
  },
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-omni-1.2-flash',
      pricing: PRICING,
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
