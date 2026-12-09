import 'server-only'

import { isNil } from 'lodash-es'

import type { UpaiModel } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolBinding } from '@/core/schemas/tool-record'

import { getEndpoint } from '../providers/custom/endpoint-source'
import { customRunPriceFromUsd } from '../providers/custom/pricing'
import { readEndpointModels } from './endpoint-model-cache'

function modelUsdOf(models: readonly UpaiModel[], modelId: string): number {
  const match = models.find((model) => {
    return model.id === modelId
  })

  return match?.pricing.per_run_usd ?? 0
}

function pricingOf(endpoint: CustomEndpoint | null) {
  return endpoint?.pricing ?? null
}

/**
 * Price resolved from the endpoint, never from the request body.
 */
export async function toolEstimate(binding: ToolBinding | undefined): Promise<number> {
  if (isNil(binding) || binding.provider !== 'custom' || isNil(binding.endpointId)) {
    return 0
  }

  const endpointId = binding.endpointId
  const endpoint = await getEndpoint(endpointId)
  const cached = await readEndpointModels(endpointId)
  const models = [...(cached?.video ?? []), ...(cached?.image ?? [])]

  return (
    customRunPriceFromUsd({
      pricing: pricingOf(endpoint),
      modelUsd: modelUsdOf(models, binding.modelId),
      seconds: 1,
    }) ?? 0
  )
}
