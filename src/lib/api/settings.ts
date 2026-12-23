'use client'

import { mutate } from 'swr'

import type { ProviderKindId, StorageProviderId } from '@/core/providers/types'
import type { SecretName } from '@/core/secret-names'
import type { SecretAccessAction, SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { EngineDeviceSetting } from '@/core/settings/engine-device'
import type { SecretStatus, TestResult } from '@/core/types'
import { ENGINE_DEVICE_KEY, SECRETS_KEY } from '@/lib/api/swr-keys'
import { apiPost, apiRequest, fetcher } from '@/lib/fetcher'

import { refreshRemoteStatus } from './remote'

export type SecretTarget = ProviderKindId | StorageProviderId

export function fetchSecrets(): Promise<SecretStatus> {
  return fetcher<SecretStatus>(SECRETS_KEY)
}

/** Retries a failed keychain load. */
export async function retrySecrets(): Promise<SecretStatus> {
  const next = await apiPost<SecretStatus>(`${SECRETS_KEY}/reload`)

  await mutate(SECRETS_KEY, next, { revalidate: false })
  await refreshRemoteStatus()

  return next
}

/** Saves only the given keys. `null` removes a key. */
export async function saveSecrets(
  values: Partial<Record<SecretName, string | null>>,
): Promise<SecretStatus> {
  const next = await apiRequest<SecretStatus>(SECRETS_KEY, {
    method: 'PUT',
    body: JSON.stringify({ values }),
  })

  await mutate(SECRETS_KEY, next, { revalidate: false })
  await refreshRemoteStatus()

  return next
}

/**
 * Resolves the startup access or restore prompt.
 */
export async function resolveSecretAccess(action: SecretAccessAction): Promise<SecretStatus> {
  const next = await apiPost<SecretStatus>(`${SECRETS_KEY}/access`, { action })

  await mutate(SECRETS_KEY, next, { revalidate: false })
  await refreshRemoteStatus()

  return next
}

export interface SwitchSecretStorageParams {
  isEmpty?: boolean
}

/**
 * Moves saved keys to the chosen storage and returns fresh status.
 */
interface SecretStorageRequestBody {
  storage: SecretStorageChoice
  empty?: boolean
}

export async function switchSecretStorage(
  storage: SecretStorageChoice,
  params: SwitchSecretStorageParams = {},
): Promise<SecretStatus> {
  const body: SecretStorageRequestBody = { storage }

  if (params.isEmpty === true) {
    body.empty = true
  }

  const next = await apiRequest<SecretStatus>(`${SECRETS_KEY}/storage`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })

  await mutate(SECRETS_KEY, next, { revalidate: false })
  await refreshRemoteStatus()

  return next
}

/**
 * Tests credentials already saved on the server.
 */
export function testSecretTarget(target: SecretTarget): Promise<TestResult> {
  return apiPost<TestResult>('/api/settings/test', { target })
}

export function fetchEngineDevice(): Promise<EngineDeviceSetting> {
  return fetcher<EngineDeviceSetting>(ENGINE_DEVICE_KEY)
}

/**
 * Saves the engine device on the server, where the next spawn reads it.
 */
export function saveEngineDevice(setting: EngineDeviceSetting): Promise<EngineDeviceSetting> {
  return apiRequest<EngineDeviceSetting>(ENGINE_DEVICE_KEY, {
    method: 'PUT',
    body: JSON.stringify(setting),
  })
}
