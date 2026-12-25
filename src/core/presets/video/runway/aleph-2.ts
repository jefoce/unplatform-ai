import type { BillingModel } from '../../../pricing/types'
import { perSecondPricing } from '../../common/pricing'
import { VIDEO_COMMON_ERRORS } from '../../common/video-errors'
import type { VideoPreset } from '../types'

// Runway Aleph 2.0 edits 2 to 30 s at up to 1080p and 30 fps and keeps the clip's size.
// Limits: https://docs.dev.runwayml.com/assets/inputs (read 2026-12-23).
// The 32 MB cap is Runway's own URL limit for videos on that page.
// Rate, minimum charge and the missing task list:
// https://openrouter.ai/api/v1/videos/models (read 2026-12-23).
const ALEPH_BILLING = {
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

export const ALEPH_2: VideoPreset = {
  id: 'aleph-2',
  title: 'Runway Aleph 2',
  description: 'Edits a clip from 2 to 30 s at up to 1080p.',
  family: 'runway',
  icon: 'sparkles',
  isEditOnly: true,
  duration: { min: 2, max: 30, default: 5 },
  aspectRatios: ['16:9'],
  defaultAspectRatio: '16:9',
  autoAspectWithFrames: false,
  promptOptional: false,
  resolutions: ['1080p'],
  defaultResolution: '1080p',
  qualities: null,
  defaultQuality: null,
  audio: { supported: false, default: false, canDisable: false },
  frames: { start: false, end: false },
  references: { image: 0, video: 0, audio: 0, videoTotalSec: 0, audioTotalSec: 0 },
  maxInputPlusOutputSec: null,
  promptMaxChars: 5000,
  seed: false,
  refLabel: '{Kind} {n}',
  edit: {
    task: 'omit',
    isChecked: false,
    clip: { minSec: 2, maxSec: 30, maxBytes: 32 * 1024 * 1024, minSidePx: 160 },
    format: {
      fps: 30,
      isExactFps: false,
      sizes: null,
      maxSize: { width: 1920, height: 1080 },
    },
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
      modelId: 'runway/aleph-2',
      pricing: perSecondPricing(
        { cents_per_second_output: 28, minimum_cents_per_generation: 56 },
        { minBillableSec: 0, billing: ALEPH_BILLING },
      ),
      transport: { image: 'base64', video: 'url', audio: 'url' },
    },
  ],
  errors: VIDEO_COMMON_ERRORS,
}
