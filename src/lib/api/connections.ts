'use client'

import { mutate } from 'swr'

import type {
  OpenRouterConnectBody,
  OpenRouterConnectResponse,
  OpenRouterConnectStatus,
  R2ConnectBody,
  R2ConnectResult,
} from '@/core/api/connections'
import { apiDelete, apiPost, fetcher } from '@/lib/fetcher'

import { refreshCatalog } from './catalog'
import { refreshCredits } from './credits'
import { refreshRemoteStatus } from './remote'
import { isEstimateKey, OPENROUTER_CONNECT_KEY, R2_CONNECT_KEY, SECRETS_KEY } from './swr-keys'

export function fetchOpenRouterConnect(): Promise<OpenRouterConnectStatus> {
  return fetcher<OpenRouterConnectStatus>(OPENROUTER_CONNECT_KEY)
}

export function startOpenRouterConnect(
  body: OpenRouterConnectBody,
): Promise<OpenRouterConnectResponse> {
  return apiPost<OpenRouterConnectResponse>(OPENROUTER_CONNECT_KEY, body)
}

export function cancelOpenRouterConnect(): Promise<OpenRouterConnectStatus> {
  return apiDelete<OpenRouterConnectStatus>(OPENROUTER_CONNECT_KEY)
}

export function connectR2(body: R2ConnectBody): Promise<R2ConnectResult> {
  return apiPost<R2ConnectResult>(R2_CONNECT_KEY, body)
}

/** Reads everything again that depends on the saved keys. */
export async function refreshAfterKeyChange(): Promise<void> {
  await mutate(SECRETS_KEY)

  await Promise.all([
    refreshCredits(true),
    refreshCatalog(),
    refreshRemoteStatus(),
    mutate(isEstimateKey),
  ])
}
