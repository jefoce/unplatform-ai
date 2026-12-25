import type { BillingModel } from '../../../pricing/types'
import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { META_VIDEO_FAMILY } from './family'

// Meta Muse Video 2 from the 2026-12-19 OpenRouter snapshot: 720p only,
// 4-30 s, fixed audio with no generate_audio parameter, no frames, no seed,
// and text plus image, video and audio inputs. The snapshot task enum stays
// unexposed until a preset control can describe it. Output and input seconds both
// bill at 0.08 USD per second.
const MUSE_BILLING = {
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

const SIZES = {
  '720p': {
    '16:9': '1280x720',
    '9:16': '720x1280',
    '1:1': '720x720',
    '4:3': '960x720',
    '3:4': '720x960',
    '21:9': '1680x720',
  },
} as const

const EDIT_SIZES = [
  { width: 1280, height: 720 },
  { width: 720, height: 1280 },
  { width: 720, height: 720 },
  { width: 960, height: 720 },
  { width: 720, height: 960 },
  { width: 1680, height: 720 },
] as const

export const MUSE_VIDEO_2: VideoPreset = {
  ...META_VIDEO_FAMILY,
  id: 'muse-video-2',
  title: 'Muse Video 2',
  description: 'Meta video model from 4 to 30 s at 720p with fixed audio.',
  duration: { min: 4, max: 30, default: 5, options: [4, 5, 8, 10, 15, 20, 30] },
  aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['720p'],
  defaultResolution: '720p',
  refLabel: '{Kind} {n}',
  outputSizes: SIZES,
  // Input clips total 30 s at most, at exactly 24 fps in one of the six sizes above:
  // https://openrouter.ai/docs/guides/overview/multimodal/video-generation (read 2026-12-23).
  // The 4 s minimum is Runway's: https://docs.dev.runwayml.com/assets/inputs (read 2026-12-23).
  edit: {
    task: 'edit',
    isChecked: false,
    clip: { minSec: 4, maxSec: 30, maxBytes: 100 * 1024 * 1024, minSidePx: 240 },
    format: { fps: 24, isExactFps: true, sizes: EDIT_SIZES, maxSize: null },
    inlineMaxBytes: null,
    images: 0,
    hasResolution: false,
    hasSeed: false,
    sendsDuration: false,
    billsInput: true,
    billsWholeSeconds: false,
  },
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'meta/muse-video-2',
      pricing: perSecondPricing(
        {
          video_input_seconds: 0.08,
          video_output_seconds_720p: 0.08,
        },
        // Bill the requested duration so the 4 s minimum stays selectable.
        { minBillableSec: 0, referenceVideoFactor: 1, billing: MUSE_BILLING },
      ),
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
