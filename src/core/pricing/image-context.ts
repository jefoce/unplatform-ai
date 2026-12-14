import { isNil } from 'lodash-es'

import { maskInputImageCount } from '../mask/input-images'
import type { ImagePreset } from '../presets/image/types'
import { renderPromptForApi } from '../prompt-tokens'
import type { ImageGenerationInput } from '../schemas/image-record'
import { type ImageQuoteContext, imageQuoteContext } from './quote'

interface ImagePriceContextParams {
  preset: ImagePreset
  input: ImageGenerationInput
  promptChars?: number
}

/**
 * Quote context with the billed mask count and the rendered prompt length.
 * Callers that only know the prompt length pass promptChars.
 */
export function imagePriceContext(params: ImagePriceContextParams): ImageQuoteContext {
  const { preset, input, promptChars } = params

  return imageQuoteContext(preset, {
    ...input,
    inputImages: maskInputImageCount({ preset, input }),
    hasMask: !isNil(input.maskPrimaryImageId),
    promptChars: promptChars ?? renderPromptForApi(input.prompt.trim(), preset).length,
  })
}
