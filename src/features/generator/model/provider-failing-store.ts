'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import { PROVIDER_FAILING_WINDOW_MS } from '@/core/constants'
import type { ErrorKind } from '@/core/provider-errors/types'
import { useNow } from '@/lib/use-now'

export interface ModelFailureOutcome {
  isSuccess: false
  at: number
  kind: ErrorKind
  reason: string
}

export interface ModelSuccessOutcome {
  isSuccess: true
  at: number
}

export type ModelSubmitOutcome = ModelFailureOutcome | ModelSuccessOutcome

interface ProviderFailingState {
  outcomes: Record<string, readonly ModelSubmitOutcome[]>
}

interface RecordModelSubmitFailureParams {
  modelId: string
  kind: ErrorKind
  reason: string
}

export const useProviderFailingStore = create<ProviderFailingState>(() => {
  return { outcomes: {} }
})

export function recordModelSubmitFailure(params: RecordModelSubmitFailureParams): void {
  const { modelId, kind, reason } = params

  useProviderFailingStore.setState((state) => {
    const previous = state.outcomes[modelId] ?? []
    const next = [...previous, { isSuccess: false, at: Date.now(), kind, reason }].slice(-2)

    return { outcomes: { ...state.outcomes, [modelId]: next } }
  })
}

/**
 * A completed submit resets the model so one later failure stays silent.
 */
export function recordModelSubmitSuccess(modelId: string): void {
  useProviderFailingStore.setState((state) => {
    if (isNil(state.outcomes[modelId])) {
      return state
    }

    const outcomes = { ...state.outcomes }

    delete outcomes[modelId]

    return { outcomes }
  })
}

function isProviderFailure(
  outcome: ModelSubmitOutcome | undefined,
): outcome is ModelFailureOutcome {
  return !isNil(outcome) && !outcome.isSuccess && outcome.kind === 'provider'
}

function isFresh(at: number, now: number): boolean {
  return now - at < PROVIDER_FAILING_WINDOW_MS
}

/**
 * Last failure reason when both recent submits failed at the provider within the window.
 */
export function providerFailingReason(
  outcomes: readonly ModelSubmitOutcome[] | undefined,
  now: number,
): string | null {
  if (isNil(outcomes) || outcomes.length < 2) {
    return null
  }

  const latest = outcomes.at(-1)
  const previous = outcomes.at(-2)

  if (!isProviderFailure(latest) || !isProviderFailure(previous)) {
    return null
  }

  if (!isFresh(latest.at, now) || !isFresh(previous.at, now)) {
    return null
  }

  return latest.reason
}

export function useProviderFailingReason(modelId: string): string | null {
  const outcomes = useProviderFailingStore((state) => {
    return state.outcomes[modelId]
  })

  const isActive = !isNil(outcomes) && outcomes.length >= 2
  const now = useNow(isActive)

  return providerFailingReason(outcomes, now)
}

export function resetProviderFailingStore(): void {
  useProviderFailingStore.setState({ outcomes: {} })
}
