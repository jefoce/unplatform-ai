import {
  IMAGE_PROMPT_MAX_CHARS,
  IMAGE_REFERENCE_LIMITS,
  imageResolutionOptions,
  tokenPricing,
} from '../../common/options'
import type { ImagePreset } from '../types'
import { GEMINI_FAMILY, GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES } from './family'

export const GEMINI_NANO_BANANA_3: ImagePreset = {
  ...GEMINI_FAMILY,
  id: 'gemini-nano-banana-3',
  title: 'Nano Banana 3',
  description: 'Gemini image model with 1K to 4K output and up to 14 references.',
  resolutions: imageResolutionOptions(['1K', '2K', '4K']),
  defaultResolution: '1K',
  params: [...GEMINI_FAMILY.params, 'resolution'],
  maxN: 1,
  referenceMax: 14,
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-nano-banana-3',
      // $0.00004 per output token, $0.000002 image input, $0.000001 text input,
      // read 2026-12-12 from the public images catalog. Output tokens reuse the
      // Nano Banana 2 per-resolution table as an estimate, no usage data yet.
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      pricing: tokenPricing({
        outputUsd: 0.00004,
        inputImageUsd: 0.000002,
        inputTextUsd: 0.000001,
        outputTokenRules: GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES,
        referenceTokens: 258,
      }),
    },
  ],
}
