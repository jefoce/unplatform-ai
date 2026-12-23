import { omit } from 'lodash-es'
import { z } from 'zod'

import { buildPriceInputSchema } from '@/core/validation/video'
import { findVideoPresetAny } from '@/server/catalog/model-catalog'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { estimateGeneration, loadPriceDraft } from '@/server/services/estimate-generation'

export const dynamic = 'force-dynamic'

const PresetIdSchema = z.object({ presetId: z.string() }).loose()

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = await readJsonBody(request)
    const presetId = PresetIdSchema.safeParse(body)

    if (!presetId.success) {
      return zodError(presetId.error)
    }

    const preset = await findVideoPresetAny(presetId.data.presetId)

    if (!preset) {
      return jsonError({ status: 400, error: 'Unknown model' })
    }

    const input = buildPriceInputSchema(preset).safeParse(body)

    if (!input.success) {
      return zodError(input.error)
    }

    const draft = await loadPriceDraft(input.data)
    const estimate = await estimateGeneration(draft)

    return jsonResponse(omit(estimate, ['rateStamp']))
  } catch (error) {
    return errorResponse(error)
  }
}
