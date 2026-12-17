import { isNil } from 'lodash-es'

import type { PriceSource } from '../schemas/generation-record'
import type { ToolEngine } from '../tools/tool-types'

/**
 * A builtin engine runs on this machine, so its price source is local.
 */
function localPriceSource(engine: ToolEngine): PriceSource | null {
  if (engine === 'builtin') {
    return 'local'
  }

  return null
}

/**
 * A builtin engine run is local.
 * Old builtin records stored it as unknown.
 */
export function priceSourceForTool(engine: ToolEngine, priceSource: PriceSource): PriceSource {
  return localPriceSource(engine) ?? priceSource
}

/**
 * New tool cost source.
 * Builtin is local, a priced custom run is fallback, else unknown.
 */
export function newToolPriceSource(engine: ToolEngine, price: number | null): PriceSource {
  const local = localPriceSource(engine)

  if (!isNil(local)) {
    return local
  }

  if (isNil(price)) {
    return 'unknown'
  }

  return 'fallback'
}

export interface NewToolCostFields {
  estimatedUsd: number | null
  actualUsd: number | null
  priceSource: PriceSource
}

interface NewToolCostParams {
  engine: ToolEngine
  estimate: number | null
}

/**
 * Cost fields for a queued tool run.
 * A builtin run is free, a custom run carries its estimate or unknown.
 */
export function newToolCostFields(params: NewToolCostParams): NewToolCostFields {
  const { engine, estimate } = params

  if (engine === 'builtin') {
    return { estimatedUsd: 0, actualUsd: 0, priceSource: 'local' }
  }

  return {
    estimatedUsd: estimate,
    actualUsd: null,
    priceSource: newToolPriceSource(engine, estimate),
  }
}
