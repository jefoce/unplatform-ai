import { isNil } from 'lodash-es'

import type { CatalogEntry } from '../catalog'

interface PriceSourceInfo {
  local: boolean
}

/**
 * A local model at 0 hides its price. An API model at 0 still shows "$0.00".
 * A null price hides for local and stays visible for an API model.
 */
export function showPrice(source: PriceSourceInfo, usd: number | null): boolean {
  if (isNil(usd)) {
    return !source.local
  }

  return !source.local || usd > 0
}

/**
 * Price visibility for a catalog entry.
 * Visible while the catalog loads.
 */
export function isPriceVisibleFor(entry: CatalogEntry | null, usd: number | null): boolean {
  if (isNil(entry)) {
    return true
  }

  return showPrice(entry.source, usd)
}
