'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'
import { z } from 'zod'

import { isNonEmptyString } from '@/core/guards'
import { r2TestText } from '@/core/provider-errors/r2'
import { STORAGE_PROVIDER_IDS } from '@/core/providers/types'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { SecretBackendKind, SecretStatus, TestResult } from '@/core/types'
import { refreshSecretData } from '@/lib/api/secrets-refresh'
import { fetchSecrets } from '@/lib/api/settings'
import { SECRETS_KEY } from '@/lib/api/swr-keys'
import { readLocal, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { openSettings, type SettingsSection } from './settings-store'

export type TestTone = 'ok' | 'error' | 'info'

export interface TestMessage {
  tone: TestTone
  text: string
}

const PROMPTED_KEY = STORAGE_KEYS.settingsPrompted
const PROMPTED_VALUE = z.union([z.boolean(), z.string(), z.number()])

let didSeePrompt = false

/**
 * Refetches key-dependent data once the keychain prompt resolves.
 */
function noteSecretStatus(status: SecretStatus | undefined): void {
  if (isNil(status)) {
    return
  }

  if (!isNil(status.prompt)) {
    didSeePrompt = true

    return
  }

  if (status.loading || !didSeePrompt) {
    return
  }

  didSeePrompt = false
  void refreshSecretData()
}

/**
 * Status of stored keys, without values.
 */
export function useSecrets() {
  const {
    data,
    isLoading,
    mutate: refresh,
  } = useSWR<SecretStatus>(SECRETS_KEY, fetchSecrets, {
    // Poll past the app-wide dedupe window and keep polling in a hidden tab.
    dedupingInterval: 0,
    revalidateOnFocus: false,
    refreshWhenHidden: true,
    refreshInterval: (latest) => {
      const interval = latest?.loading === true ? 500 : 0

      return interval
    },
  })

  useEffect(() => {
    noteSecretStatus(data)
  }, [data])

  return {
    status: data,
    isLoading,
    refresh: () => {
      return refresh()
    },
  }
}

/** OS label for the keychain backend. */
function keychainLabel(): string {
  const platform = typeof navigator === 'undefined' ? '' : navigator.userAgent

  if (/Mac/.test(platform)) {
    return 'macOS Keychain'
  }

  if (/Win/.test(platform)) {
    return 'Windows Credential Manager'
  }

  return 'system keychain'
}

/** Turns a test response into display text. */
export function testLine(target: SettingsSection, result: TestResult): TestMessage {
  if (!result.ok) {
    if (!isNonEmptyString(result.error)) {
      return { tone: 'error', text: 'Test failed' }
    }

    const text = r2TestText(result.error) ?? result.error

    return { tone: 'error', text }
  }

  if ((STORAGE_PROVIDER_IDS as readonly string[]).includes(target)) {
    const text = result.mock === true ? 'Upload, read, delete OK (mock)' : 'Upload, read, delete OK'

    return { tone: 'ok', text }
  }

  if (isNonEmptyString(result.label)) {
    return { tone: 'ok', text: `Key works (label: "${result.label}")` }
  }

  const text = result.mock === true ? 'Key works (mock)' : 'Key works'

  return { tone: 'ok', text }
}

/**
 * Footer text for the active backend.
 */
export function backendNote(
  backend: SecretBackendKind | undefined,
  storageChoice: SecretStorageChoice | undefined,
): string | null {
  if (backend === 'keychain') {
    return `Stored in ${keychainLabel()}`
  }

  if (backend === 'file') {
    if (storageChoice === 'file') {
      return 'Stored in a file'
    }

    return 'Stored in a file: no system keychain found'
  }

  return null
}

/** Opens Settings once when no key exists and the app is not mocked. */
export function useSettingsPrompt(
  status: SecretStatus | undefined,
  isMock: boolean | undefined,
): void {
  useEffect(() => {
    if (!status || isNil(isMock) || status.loading) {
      return
    }

    if (status.keys.OPENROUTER_API_KEY.set || isMock) {
      return
    }

    const stored = readLocal(PROMPTED_KEY, PROMPTED_VALUE)

    if (!stored.ok) {
      return
    }

    if (!isNil(stored.value) && Boolean(stored.value)) {
      return
    }

    writeLocal(PROMPTED_KEY, true)
    openSettings('openrouter')
  }, [status, isMock])
}
