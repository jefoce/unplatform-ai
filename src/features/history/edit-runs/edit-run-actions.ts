'use client'

import { isNil, omit } from 'lodash-es'
import { toast } from 'sonner'

import { PRICE_CHANGED_STATUS } from '@/core/api/video'
import { inputForSubmit } from '@/core/input-for-submit'
import { formatUsd } from '@/core/pricing/format'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { editRetryOf } from '@/core/video-edit/retry-decision'
import { refreshCredits } from '@/lib/api/credits'
import {
  deleteGeneration,
  fetchEstimate,
  fetchGenerationsByIds,
  retryEditRequest,
} from '@/lib/api/generations'
import { generationEstimateKey } from '@/lib/api/swr-keys'
import { ApiError } from '@/lib/fetcher'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { toastError } from '@/lib/notify'

import { confirmRegenerateAction } from '../actions/confirm-regenerate'
import { retryDownload } from '../actions/record-actions'

const inFlight = new Set<string>()

async function loadRun(id: string): Promise<GenerationRecord | null> {
  const result = await fetchGenerationsByIds([id])

  return result.items[0] ?? null
}

/**
 * Starts the new run at the price the user saw. Returns false when that price is out of date,
 * so the question is asked again.
 */
async function replaceRun(id: string, expectedUsd: number): Promise<boolean> {
  try {
    await retryEditRequest(id, { expectedUsd })

    return true
  } catch (error) {
    if (error instanceof ApiError && error.status === PRICE_CHANGED_STATUS) {
      return false
    }

    throw error
  } finally {
    await Promise.all([refreshHistoryFeeds(), refreshCredits(true)])
  }
}

/**
 * Current price of the same edit. Without one there is nothing to agree to.
 */
async function currentUsd(record: GenerationRecord): Promise<number> {
  const body = omit(inputForSubmit(record.input), ['prompt', 'seed'])
  const estimate = await fetchEstimate(generationEstimateKey(JSON.stringify(body)))

  if (isNil(estimate.estimatedUsd)) {
    throw new Error('The price is not available right now. Try again in a moment.')
  }

  return estimate.estimatedUsd
}

function retryDescription(usd: number, isUncertain: boolean): string {
  const question = `Run this edit again for ${formatUsd(usd)}?`

  if (!isUncertain) {
    return question
  }

  return `The first run may have been charged. Check your OpenRouter activity first. ${question}`
}

/**
 * Asks with the current price, and asks again when it changed in the meantime.
 */
async function confirmPaidRetry(record: GenerationRecord, isUncertain: boolean): Promise<void> {
  const usd = await currentUsd(record)
  let isCurrentPrice = true

  await confirmRegenerateAction({
    description: retryDescription(usd, isUncertain),
    onConfirm: async () => {
      isCurrentPrice = await replaceRun(record.id, usd)
    },
  })

  if (!isCurrentPrice) {
    toast('The price changed')
    await confirmPaidRetry(record, isUncertain)
  }
}

async function retryEditRun(id: string): Promise<void> {
  if (inFlight.has(id)) {
    return
  }

  inFlight.add(id)

  try {
    const failed = await loadRun(id)

    if (isNil(failed)) {
      return
    }

    const retry = editRetryOf(failed)

    // The provider still has a result that only failed to download, so it is not paid twice.
    if (retry === 'download') {
      await retryDownload(id)

      return
    }

    if (retry === 'blocked') {
      await refreshHistoryFeeds()

      return
    }

    await confirmPaidRetry(failed, retry === 'uncertain')
  } finally {
    inFlight.delete(id)
  }
}

async function dismissEditRun(id: string): Promise<void> {
  await deleteGeneration(id)
  await refreshHistoryFeeds()
}

/**
 * Retry control of a failed edit row.
 */
export function handleRetryEditRun(id: string): void {
  void retryEditRun(id).catch(toastError)
}

/**
 * Dismiss control of a failed edit row.
 */
export function handleDismissEditRun(id: string): void {
  void dismissEditRun(id).catch(toastError)
}
