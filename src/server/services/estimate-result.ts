import 'server-only'

import { isNil } from 'lodash-es'

import type { GenerationEstimate } from '@/core/api/video'
import type { Quote } from '@/core/pricing/types'

import { isMockMode } from '../config/mock-mode'

interface VideoEstimateResultParams {
  estimate: Quote
  list: Quote | null
  learnedUsd: number | null
  duration: number
  discountPct: number
  referenceSeconds: number
}

/**
 * Final estimate for a priced video draft.
 * A learned charge replaces the total and list with no fake strike.
 */
export function videoEstimateResult(params: VideoEstimateResultParams): GenerationEstimate {
  const { estimate, list, learnedUsd, duration, discountPct, referenceSeconds } = params

  if (!isNil(learnedUsd)) {
    return {
      estimatedUsd: learnedUsd,
      listUsd: learnedUsd,
      pricePerSec: learnedUsd / duration,
      priceSource: estimate.source,
      discount: 0,
      referenceSeconds,
      isApproximate: false,
      isLearned: true,
    }
  }

  return {
    estimatedUsd: estimate.total,
    listUsd: list?.total ?? estimate.total,
    pricePerSec: estimate.perUnit,
    priceSource: estimate.source,
    discount: discountPct,
    referenceSeconds,
    isApproximate: estimate.isApproximate && !isMockMode(),
    isLearned: false,
  }
}
