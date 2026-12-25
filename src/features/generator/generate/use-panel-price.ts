'use client'

import { isNil, omit } from 'lodash-es'
import useSWR from 'swr'
import { useShallow } from 'zustand/react/shallow'

import type { GenerationEstimate } from '@/core/api/video'
import { PRICE_DEBOUNCE_MS } from '@/core/constants'
import { inputForSubmit } from '@/core/input-for-submit'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { fetchEstimate } from '@/lib/api/generations'
import { generationEstimateKey } from '@/lib/api/swr-keys'
import { useDebouncedValue } from '@/lib/use-debounced-value'

import { useGeneratorStore } from '../store/store'

type PriceDraft = Omit<GenerationInput, 'prompt' | 'seed'>

interface PriceFields {
  price: number | null
  listPrice: number | null
  discount: number
  isApproximate: boolean
  isLearned: boolean
}

/** Price-only body. Prompt and seed never reach the estimate key. */
function priceJson(draft: PriceDraft): string {
  const full = inputForSubmit({ ...draft, prompt: '', seed: null })

  return JSON.stringify(omit(full, ['prompt', 'seed']))
}

/** Price fields for one quote, dropped when its key failed. */
function priceFields(data: GenerationEstimate | undefined, isFailed: boolean): PriceFields {
  if (isFailed || isNil(data)) {
    return { price: null, listPrice: null, discount: 0, isApproximate: false, isLearned: false }
  }

  return {
    price: data.estimatedUsd,
    listPrice: data.listUsd,
    discount: data.discount,
    isApproximate: data.isApproximate,
    isLearned: data.isLearned,
  }
}

/** Server price for the current draft, with the list price when discounted. */
export function usePanelPrice(isEnabled: boolean) {
  const draft = useGeneratorStore(
    useShallow((state) => {
      return {
        presetId: state.presetId,
        tab: state.tab,
        audio: state.audio,
        duration: state.duration,
        aspectRatio: state.aspectRatio,
        resolution: state.resolution,
        quality: state.quality,
        frames: state.frames,
        references: state.references,
        editSource: state.editSource,
      }
    }),
  )

  const json = priceJson(draft)
  const debouncedJson = useDebouncedValue(json, PRICE_DEBOUNCE_MS)

  const estimateKey = generationEstimateKey(debouncedJson)
  const key = isEnabled ? estimateKey : null

  const { data, error, isLoading } = useSWR<GenerationEstimate>(key, fetchEstimate, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    keepPreviousData: true,
    // A failed quote leaves the submit gate on "Price unavailable" for good, so retry it.
    shouldRetryOnError: true,
    errorRetryCount: 2,
  })

  const isDebouncePending = json !== debouncedJson

  return {
    ...priceFields(data, !isNil(error)),
    isLoading: isEnabled && (isDebouncePending || isLoading),
  }
}
