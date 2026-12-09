import { isNil } from 'lodash-es'

import type { PriceSource } from '../schemas/generation-record'
import type { ToolEngine } from '../tools/tool-types'

/**
 * A builtin engine run is local.
 * Old builtin records stored it as unknown.
 */
export function priceSourceForTool(engine: ToolEngine, priceSource: PriceSource): PriceSource {
  if (engine === 'builtin') {
    return 'local'
  }

  return priceSource
}

/**
 * New tool cost source.
 * Builtin is local, a priced custom run is fallback, else unknown.
 */
export function newToolPriceSource(engine: ToolEngine, price: number | null): PriceSource {
  if (engine === 'builtin') {
    return 'local'
  }

  if (isNil(price)) {
    return 'unknown'
  }

  return 'fallback'
}
