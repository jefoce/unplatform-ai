import type { UpaiModel } from '@/core/protocol/upai'

/**
 * Full protocol model with defaults a tool test does not care about.
 */
export function customModel(overrides: Partial<UpaiModel> = {}): UpaiModel {
  const base: UpaiModel = {
    id: 'tool-x',
    name: 'Tool X',
    description: '',
    kind: 'image',
    status: 'ready',
    status_reason: null,
    updated_at: '',
    pricing: { per_run_usd: 0 },
    capabilities: {
      prompt: { required: false, max_chars: 0 },
      negative_prompt: false,
      references: {
        image: { max: 0, required: 0 },
        video: { max: 0, required: 0 },
        audio: { max: 0, required: 0 },
      },
      resolutions: [],
      default_resolution: '',
      aspect_ratios: [],
      default_aspect_ratio: '',
      sizes: {},
      seed: false,
      reference_limits: { image: { max_bytes: 0, formats: [] } },
    },
  }

  return { ...base, ...overrides }
}
