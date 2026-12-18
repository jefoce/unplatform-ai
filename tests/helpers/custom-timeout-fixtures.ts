import { VIDEO_PRESETS } from '@/core/presets'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { GenerationInput } from '@/core/schemas/generation-record'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import type { ResolvedMedia } from '@/server/providers/types'

const IMAGE_BASE = findImagePreset(DEFAULT_IMAGE_PRESET_ID)

if (IMAGE_BASE === null) {
  throw new Error('image preset missing')
}

export const IMAGE_PRESET: ImagePreset = {
  ...IMAGE_BASE,
  id: 'custom.ep1.sdxl',
  title: 'SDXL',
  seed: true,
  params: ['n', 'aspect_ratio', 'resolution', 'seed', 'input_references'],
  maxN: 4,
  bindings: [
    {
      provider: 'custom',
      modelId: 'sdxl',
      pricing: { formula: 'perRun', skuRules: [], fallback: { run: 0 } },
    },
  ],
}

export const IMAGE_INPUT: ImageGenerationInput = {
  presetId: 'custom.ep1.sdxl',
  prompt: 'a cat',
  count: 1,
  aspectRatio: '1:1',
  resolution: '1K',
  quality: null,
  background: null,
  references: [],
  seed: 7,
}

export const VIDEO_PRESET: VideoPreset = {
  ...VIDEO_PRESETS[0],
  id: 'custom.ep1.wan22',
  title: 'Local Wan',
  seed: true,
  frames: { start: true, end: true },
  bindings: [
    {
      provider: 'custom',
      modelId: 'wan22',
      pricing: { formula: 'perRun', skuRules: [], fallback: { run: 0 } },
      transport: { image: 'base64', video: 'base64', audio: 'base64' },
    },
  ],
}

export const VIDEO_INPUT: GenerationInput = {
  presetId: 'custom.ep1.wan22',
  tab: 'frames',
  prompt: 'a cat',
  audio: false,
  duration: 5,
  aspectRatio: '16:9',
  resolution: '720p',
  quality: null,
  frames: { start: 'start', end: 'end' },
  references: [],
  seed: 42,
}

export const VIDEO_MEDIA: Record<string, ResolvedMedia> = {
  start: { id: 'start', kind: 'image', url: 'data:image/png;base64,AA' },
  end: { id: 'end', kind: 'image', url: 'data:image/png;base64,BB' },
}
