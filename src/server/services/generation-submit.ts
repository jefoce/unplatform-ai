import 'server-only'

import { z } from 'zod'

import { buildInputSchema } from '@/core/validation/video'

import { findVideoPresetAny } from '../catalog/model-catalog'
import { jsonError, jsonResponse, zodError } from '../http'
import { readJsonBody } from '../request-guard'
import { secretsReady } from '../secrets'
import { createGeneration } from './create-generation'
import { idempotencyKeyOf, withIdempotency } from './idempotency'

const PresetIdSchema = z.object({ presetId: z.string() }).loose()

export async function submitGeneration(request: Request): Promise<Response> {
  const body = await readJsonBody(request)
  const presetId = PresetIdSchema.safeParse(body)

  if (!presetId.success) {
    return zodError(presetId.error)
  }

  const preset = await findVideoPresetAny(presetId.data.presetId)

  if (!preset) {
    return jsonError({ status: 400, error: 'Unknown model' })
  }

  const input = buildInputSchema(preset).safeParse(body)

  if (!input.success) {
    return zodError(input.error)
  }

  await secretsReady()

  const created = await withIdempotency({
    key: idempotencyKeyOf(request),
    run: () => {
      return createGeneration(input.data)
    },
  })

  return jsonResponse(created, { status: 201 })
}
