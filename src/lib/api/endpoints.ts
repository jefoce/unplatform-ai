'use client'

import { mutate } from 'swr'

import type {
  EndpointOverview,
  EndpointTestBody,
  EndpointTestResult,
  SaveEndpointsParams,
} from '@/core/api/endpoints'
import {
  type PackInstallBody,
  type PackInstallResult,
  PackInstallResultSchema,
} from '@/core/api/pack-install'
import { apiDelete, apiPost, apiRequest, fetcher } from '@/lib/fetcher'

import { ENDPOINTS_KEY } from './swr-keys'

export function fetchEndpoints(): Promise<EndpointOverview> {
  return fetcher<EndpointOverview>(ENDPOINTS_KEY)
}

/** Saves the whole draft: endpoints, tokens and removed ids in one PUT. */
export async function saveEndpoints(params: SaveEndpointsParams): Promise<EndpointOverview> {
  const next = await apiRequest<EndpointOverview>(ENDPOINTS_KEY, {
    method: 'PUT',
    body: JSON.stringify(params),
  })

  await mutate(ENDPOINTS_KEY, next, { revalidate: false })

  return next
}

export function testEndpoint(params: EndpointTestBody): Promise<EndpointTestResult> {
  return apiPost<EndpointTestResult>(`${ENDPOINTS_KEY}/test`, params)
}

/** Installs our pack through ComfyUI Manager. Takes up to a few minutes. */
export async function installPack(params: PackInstallBody): Promise<PackInstallResult> {
  return PackInstallResultSchema.parse(await apiPost(`${ENDPOINTS_KEY}/install`, params))
}

/** Revalidates the endpoint overview after a settings save. */
export async function refreshEndpoints(): Promise<void> {
  await mutate(ENDPOINTS_KEY)
}

/** Drops server-owned draft test results after Save or Cancel. */
export async function clearEndpointTests(): Promise<void> {
  await apiDelete<void>(ENDPOINTS_KEY)
}
