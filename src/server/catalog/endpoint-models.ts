import 'server-only'

import { isEmpty } from 'lodash-es'
import { z } from 'zod'

import { parseUpaiModelEntries, type UpaiModel, type UpaiSkippedModel } from '@/core/protocol/upai'

import { logSkippedUpaiModels } from '../providers/custom/upai-model-list'

const ModelListPayloadSchema = z
  .object({
    data: z.array(z.unknown()),
  })
  .loose()

export interface ParsedEndpointModels {
  models: readonly UpaiModel[]
  skipped: readonly UpaiSkippedModel[]
}

/**
 * Parses each model on its own.
 * One malformed entry is skipped with a logged reason and the rest of the list loads.
 */
export function parseEndpointModels(payload: unknown, path: string): ParsedEndpointModels {
  const list = ModelListPayloadSchema.safeParse(payload)

  if (!list.success) {
    throw new Error('Invalid model list response')
  }

  const { models, skipped } = parseUpaiModelEntries(list.data.data)

  logSkippedUpaiModels(skipped)

  if (!isEmpty(skipped)) {
    console.warn(`[endpoint-models] skipped ${skipped.length} malformed models on ${path}`)
  }

  return { models, skipped }
}
