'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'
import { useShallow } from 'zustand/react/shallow'

import { imageEstimateBody } from '@/core/api/image'
import { PRICE_DEBOUNCE_MS } from '@/core/constants'
import { findImagePreset } from '@/core/presets/image'
import type { PriceQuote } from '@/core/pricing/types'
import { fetchImageEstimate } from '@/lib/api/images'
import { type ImageEstimateKey, imageEstimateKey } from '@/lib/api/swr-keys'
import { useDebouncedValue } from '@/lib/use-debounced-value'

import { imageInputFromState } from './image-submit-input'
import { useImageGeneratorStore } from './store'

interface EstimateFields {
  usd: number | null
  listPrice: number | null
  isApproximate: boolean
  isPriceUnknown: boolean
  isLearned: boolean
}

/**
 * Estimate fields for one quote, dropped when its key failed.
 * A quote with a null amount is unknown, not failed, so the run stays allowed.
 */
function isLearnedQuote(data: PriceQuote | undefined): boolean {
  if (isNil(data)) {
    return false
  }

  return data.isLearned
}

function estimateFields(data: PriceQuote | undefined, isFailed: boolean): EstimateFields {
  if (isFailed) {
    return {
      usd: null,
      listPrice: null,
      isApproximate: false,
      isPriceUnknown: false,
      isLearned: false,
    }
  }

  return {
    usd: data?.usd ?? null,
    listPrice: data?.listUsd ?? null,
    isApproximate: data?.isApproximate ?? false,
    isPriceUnknown: !isNil(data) && isNil(data.usd),
    isLearned: isLearnedQuote(data),
  }
}

/** Server estimate for the current image draft. */
export function useImageEstimate(isEnabled: boolean) {
  const draft = useImageGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        prompt: state.prompt,
        count: state.count,
        aspectRatio: state.aspectRatio,
        resolution: state.resolution,
        quality: state.quality,
        background: state.background,
        complexity: state.complexity,
        references: state.references,
        seed: state.seed,
        maskPrimaryImageId: state.maskPrimaryImageId,
        maskSourceRecordId: state.maskSourceRecordId,
        maskDoc: state.maskDoc,
        masks: state.masks,
      }
    }),
  )

  const preset = findImagePreset(draft.presetId)
  const json = JSON.stringify(imageEstimateBody(imageInputFromState(draft), preset))
  const debouncedJson = useDebouncedValue(json, PRICE_DEBOUNCE_MS)
  let key: ImageEstimateKey | null = null

  if (isEnabled) {
    key = imageEstimateKey(debouncedJson)
  }

  const { data, error, isLoading } = useSWR<PriceQuote>(key, fetchImageEstimate, {
    keepPreviousData: true,
    revalidateOnFocus: false,
    revalidateIfStale: false,
    shouldRetryOnError: false,
  })

  return {
    ...estimateFields(data, !isNil(error)),
    isLoading: isEnabled && (json !== debouncedJson || isLoading),
  }
}
