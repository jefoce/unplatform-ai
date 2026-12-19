import 'server-only'

import { isNil } from 'lodash-es'

import type { UpaiModel } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolBinding } from '@/core/schemas/tool-record'

import { readEndpointModels } from '../catalog/endpoint-model-cache'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { customRunPriceFromUsd } from '../providers/custom/pricing'

function modelUsdOf(models: readonly UpaiModel[], modelId: string): number | null {
  const match = models.find((model) => {
    return model.id === modelId
  })

  const usd = match?.pricing.per_run_usd

  if (isNil(usd) || usd <= 0) {
    return null
  }

  return usd
}

function pricingOf(endpoint: CustomEndpoint | null) {
  return endpoint?.pricing ?? null
}

/**
 * Price resolved from the endpoint, never from the request body.
 * Null when the endpoint has no price.
 */
export async function toolEstimate(binding: ToolBinding | undefined): Promise<number | null> {
  if (isNil(binding) || binding.provider !== 'custom' || isNil(binding.endpointId)) {
    return null
  }

  const endpointId = binding.endpointId
  const endpoint = await getEndpoint(endpointId)
  const cached = await readEndpointModels(endpointId)
  const models = [...(cached?.video ?? []), ...(cached?.image ?? [])]

  return customRunPriceFromUsd({
    pricing: pricingOf(endpoint),
    modelUsd: modelUsdOf(models, binding.modelId),
    seconds: 1,
  })
}
