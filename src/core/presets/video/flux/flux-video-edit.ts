import type { BillingModel } from '../../../pricing/types'
import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { FLUX_VIDEO_FAMILY } from './family'

// FLUX Video Edit [fast]. Length, shape, frame rate and audio follow the clip, and
// seed, duration, resolution, aspect ratio and generate_audio return HTTP 422.
// Limits: https://docs.bfl.ml/flux_tools/flux_video_edit.md (read 2026-12-23).
// Rate: https://openrouter.ai/api/v1/videos/models (read 2026-12-23).
const FLUX_EDIT_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: false,
    usesQuality: false,
    usesAudio: false,
    usesVideoInput: false,
  },
} satisfies BillingModel

export const FLUX_VIDEO_EDIT: VideoPreset = {
  ...FLUX_VIDEO_FAMILY,
  id: 'flux-video-edit',
  title: 'FLUX Video Edit',
  description: 'Edits a clip up to 15 s at 720p and keeps its length and audio.',
  isEditOnly: true,
  duration: { min: 1, max: 15, default: 5 },
  aspectRatios: ['16:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['720p'],
  defaultResolution: '720p',
  frames: { start: false, end: false },
  references: { image: 0, video: 0, audio: 0, videoTotalSec: 0, audioTotalSec: 0 },
  promptMaxChars: 4096,
  seed: false,
  refLabel: '{Kind} {n}',
  edit: {
    task: 'edit',
    isChecked: false,
    clip: { minSec: 0.71, maxSec: 15, maxBytes: 50 * 1024 * 1024, minSidePx: 160 },
    format: null,
    inlineMaxBytes: null,
    images: 0,
    hasResolution: false,
    hasSeed: false,
    sendsDuration: false,
    billsInput: false,
    billsWholeSeconds: false,
  },
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'black-forest-labs/flux-video-edit',
      pricing: perSecondPricing(
        { cents_per_second_output: 3 },
        { minBillableSec: 0, billing: FLUX_EDIT_BILLING },
      ),
      transport: { image: 'base64', video: 'url', audio: 'url' },
    },
  ],
}
