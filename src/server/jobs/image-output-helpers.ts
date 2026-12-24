import 'server-only'

import { randomUUID } from 'node:crypto'

import { isEmpty, isNil, sum } from 'lodash-es'

import { PRICING_VERSION } from '@/core/constants'
import { INTERRUPT_SENDING_TEXT } from '@/core/provider-errors/app'
import type {
  ImageCost,
  ImageCostUsage,
  ImageOutput,
  ImageRecord,
  ImageRecordStatus,
} from '@/core/schemas/image-record'

import { logFinishedRunCost } from './cost-log'
import type { CallOutcome } from './image-calls'

/** Planned id written at submit time, or a fresh one for legacy records. */
export function plannedOutputId(record: ImageRecord, index: number): string {
  return record.outputs[index]?.id ?? randomUUID()
}

interface FailedOutputParams {
  id: string
  index: number
  error: string
  errorStatus?: number
}

export function failedOutput(params: FailedOutputParams): ImageOutput {
  const { id, index, error, errorStatus } = params

  return { id, index, status: 'failed', error, errorStatus }
}

interface FailedRangeParams {
  record: ImageRecord
  outcome: CallOutcome
  error: string
}

export function failedRange(params: FailedRangeParams): ImageOutput[] {
  const { record, outcome, error } = params

  return Array.from({ length: outcome.count }, (_, offset) => {
    const index = outcome.start + offset

    return failedOutput({
      id: plannedOutputId(record, index),
      index,
      error,
      errorStatus: outcome.errorStatus,
    })
  })
}

export function imageStatusFor(outputs: ImageOutput[]): ImageRecordStatus {
  const saved = outputs.filter((output) => {
    return output.status === 'saved'
  }).length

  if (saved === 0) {
    return 'failed'
  }

  if (saved === outputs.length) {
    return 'completed'
  }

  return 'partial'
}

/**
 * Fills pending outputs from a disk scan.
 * An output settled after the scan is newer, so the scan never replaces it.
 */
export function mergeRecovered(
  current: readonly ImageOutput[],
  recovered: readonly ImageOutput[],
): ImageOutput[] {
  return current.map((output) => {
    if (output.status !== 'pending') {
      return output
    }

    const found = recovered.find((item) => {
      return item.id === output.id
    })

    return found ?? output
  })
}

function sumKnown(values: readonly (number | null | undefined)[]): number | null {
  const known = values.filter((value): value is number => {
    return !isNil(value)
  })

  if (isEmpty(known)) {
    return null
  }

  return sum(known)
}

/**
 * Sums the reported usage across the calls that carry it.
 */
function usageFor(outcomes: readonly CallOutcome[]): ImageCostUsage | undefined {
  const usages = outcomes
    .map((outcome) => {
      return outcome.usage
    })
    .filter((usage): usage is ImageCostUsage => {
      return !isNil(usage)
    })

  if (isEmpty(usages)) {
    return undefined
  }

  const generationId =
    usages.find((usage) => {
      return !isNil(usage.generationId)
    })?.generationId ?? null

  return {
    generationId,
    inputTextTokens: sumKnown(
      usages.map((usage) => {
        return usage.inputTextTokens
      }),
    ),
    inputImageTokens: sumKnown(
      usages.map((usage) => {
        return usage.inputImageTokens
      }),
    ),
    outputImageTokens: sumKnown(
      usages.map((usage) => {
        return usage.outputImageTokens
      }),
    ),
    reasoningTokens: sumKnown(
      usages.map((usage) => {
        return usage.reasoningTokens
      }),
    ),
    reportedCostUsd: sumKnown(
      usages.map((usage) => {
        return usage.reportedCostUsd
      }),
    ),
  }
}

export function costFor(record: ImageRecord, outcomes: CallOutcome[]): ImageCost {
  const succeeded = outcomes.filter((outcome) => {
    return isNil(outcome.error)
  })

  const isMaybeCharged =
    record.cost.mayHaveBeenCharged === true ||
    outcomes.some((outcome) => {
      return outcome.isUncertain
    })

  const costs = succeeded.map((outcome) => {
    return outcome.costUsd
  })

  // Failed calls cost nothing. A success with no reported cost makes the total unknown.
  const isUnknown = costs.some((costUsd) => {
    return isNil(costUsd)
  })

  let actualUsd: number | null = null

  if (!isUnknown) {
    const reported = costs.filter((costUsd): costUsd is number => {
      return !isNil(costUsd)
    })

    // An uncertain call may have been charged, so a lone reported zero is not the total.
    if (isEmpty(succeeded) && isMaybeCharged) {
      actualUsd = null
    } else {
      actualUsd = sum(reported)
    }
  }

  let isBilled: boolean | null = null

  if (!isNil(actualUsd)) {
    isBilled = actualUsd > 0
  }

  const usage = usageFor(succeeded)

  const cost: ImageCost = {
    ...record.cost,
    actualUsd,
    billed: isBilled,
    mayHaveBeenCharged: isMaybeCharged,
    pricingVersion: PRICING_VERSION,
  }

  if (!isNil(usage)) {
    cost.usage = usage
  }

  return cost
}

export function recordErrorStatus(outcomes: CallOutcome[]): number | undefined {
  const failed = outcomes.find((outcome) => {
    return !isNil(outcome.error)
  })

  return failed?.errorStatus
}

export function recordError(outcomes: CallOutcome[]): string | undefined {
  const hasUncertain = outcomes.some((outcome) => {
    return outcome.isUncertain
  })

  if (hasUncertain) {
    return INTERRUPT_SENDING_TEXT
  }

  const failed = outcomes.find((outcome) => {
    return !isNil(outcome.error)
  })

  return failed?.error ?? undefined
}

/**
 * Logs once when the actual price lands outside ten percent of the estimate.
 * This is the calibration signal, not a user-facing warning.
 */
export function warnOverEstimate(record: ImageRecord): void {
  const { estimatedUsd, actualUsd } = record.cost

  if (isNil(actualUsd) || isNil(estimatedUsd) || estimatedUsd <= 0) {
    return
  }

  const ratio = actualUsd / estimatedUsd

  if (ratio >= 0.9 && ratio <= 1.1) {
    logFinishedRunCost({
      kind: 'image',
      id: record.id,
      presetId: record.preset.id,
      cost: record.cost,
    })

    return
  }

  console.warn(
    `[pricing] image ${record.id} actual ${ratio.toFixed(2)}x estimate: ${record.preset.id} est ${estimatedUsd} actual ${actualUsd}`,
  )
}
