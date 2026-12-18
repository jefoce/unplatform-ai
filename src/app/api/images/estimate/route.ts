import { isEmpty, isNil } from 'lodash-es'

import { ImageEstimateSchema } from '@/core/api/image'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageDraft } from '@/core/validation/image'
import { ValidationError } from '@/server/errors'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { priceImage } from '@/server/services/image-price'
import { findImagePresetAny } from '@/server/services/model-catalog'
import { loadUploadsByIds } from '@/server/services/uploads'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = await readJsonBody(request)
    const parsed = ImageEstimateSchema.safeParse(body)

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    const preset = await findImagePresetAny(parsed.data.presetId)

    if (isNil(preset)) {
      return jsonError({ status: 400, error: 'Unknown model' })
    }

    const input: ImageGenerationInput = { ...parsed.data, prompt: '', seed: null }
    const promptChars = Math.min(parsed.data.promptChars, preset.promptMaxChars)
    const cappedPrompt = Math.min(parsed.data.promptChars, preset.promptMaxChars + 1)
    let promptLength = cappedPrompt

    if (preset.promptMaxChars === 0) {
      promptLength = 0
    } else if (preset.promptOptional !== true) {
      promptLength = Math.max(1, cappedPrompt)
    }

    // The estimate carries prompt length, not text, so validate a bounded stand-in.
    const uploads = await loadUploadsByIds(input.references)

    const problems = validateImageDraft({
      preset,
      input: { ...input, prompt: 'x'.repeat(promptLength) },
      uploads,
    })

    if (!isEmpty(problems)) {
      throw new ValidationError(problems.map(issueText))
    }

    const price = await priceImage({
      preset,
      input: { ...input, prompt: 'x'.repeat(promptLength) },
      promptChars,
    })

    return jsonResponse(price.quote)
  } catch (error) {
    return errorResponse(error)
  }
}
