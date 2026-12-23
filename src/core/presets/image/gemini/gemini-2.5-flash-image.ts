import {
  GEMINI_RATIOS_STANDARD,
  IMAGE_PROMPT_MAX_CHARS,
  IMAGE_REFERENCE_LIMITS,
  tokenPricing,
} from '../../common/options'
import type { ImagePreset } from '../types'
import { GEMINI_FAMILY, geminiBilling } from './family'

export const GEMINI_25_FLASH_IMAGE: ImagePreset = {
  ...GEMINI_FAMILY,
  id: 'gemini-2.5-flash-image',
  title: 'Nano Banana',
  description: 'Gemini image model without a resolution control, up to 3 references.',
  deprecated: true,
  replacedBy: 'gemini-nano-banana-2.1',
  aspectRatios: GEMINI_RATIOS_STANDARD,
  resolutions: null,
  defaultResolution: null,
  maxN: 1,
  referenceMax: 3,
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-2.5-flash-image',
      // $0.0000003 per input token and $0.00003 per output token, live endpoints read
      // 2026-10-29. No resolution control, so one fallback rule. 1120 output and
      // 258 reference tokens are estimates, see report.
      pricing: tokenPricing({
        outputUsd: 0.00003,
        inputImageUsd: 0.0000003,
        outputTokens: 1120,
        referenceTokens: 258,
        billing: geminiBilling({
          outputTokens: {
            kind: 'rules',
            rules: [{ when: {}, tokens: 1120 }],
            approximateReason: 'Gemini 2.5 Flash output token count is an estimate',
          },
          inputImage: {
            billable: 'input_image',
            unit: 'token',
            tokens: 258,
            isOptional: false,
            approximateReason: 'Gemini reference token count is an estimated 258 tokens per image',
          },
          inputText: null,
        }),
      }),
    },
  ],
}
