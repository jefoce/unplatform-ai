// @vitest-environment jsdom
import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  KEYCHAIN_CANCEL_LABEL,
  KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE,
  KEYCHAIN_SAVE_FILE_CONFIRM_TITLE,
  KEYCHAIN_SAVE_TO_FILE_LABEL,
} from '@/core/keychain-copy'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretStatus } from '@/core/types'
import { ApiError } from '@/lib/fetcher'
import { useGlassStore } from '@/lib/glass-store'

import { getDraftMocks, renderDraft } from './helpers/settings-draft-harness'

const mocks = getDraftMocks()

function secretStatus(overrides: Partial<SecretStatus> = {}): SecretStatus {
  const keys = Object.fromEntries(
    SECRET_NAMES.map((name: SecretName) => {
      return [name, { set: false, source: null, hint: null }]
    }),
  ) as SecretStatus['keys']

  return {
    backend: 'file',
    loading: false,
    loaded: false,
    isReading: false,
    loadError: null,
    keys,
    probeState: 'no-secure-store',
    prompt: null,
    restoreAvailable: false,
    denied: false,
    requiresFileConsent: true,
    storage: 'file',
    storageChoice: 'system',
    os: 'linux',
    fileWarning: null,
    leftover: null,
    ...overrides,
  }
}

describe('settings draft file storage consent', () => {
  it('aborts the save when the file warning is cancelled', async () => {
    mocks.confirmAction.mockResolvedValue(false)
    const { result } = renderDraft({ status: secretStatus() })

    act(() => {
      result.current.onFieldChange('OPENROUTER_API_KEY', { value: 'sk-or-v1-test-key' })
    })

    expect(result.current.canSave).toBe(true)

    await act(async () => {
      await result.current.onSave()
    })

    expect(mocks.confirmAction).toHaveBeenCalledWith({
      title: KEYCHAIN_SAVE_FILE_CONFIRM_TITLE,
      message: KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE,
      confirmLabel: KEYCHAIN_SAVE_TO_FILE_LABEL,
      cancelLabel: KEYCHAIN_CANCEL_LABEL,
      tone: 'danger',
    })

    expect(mocks.switchSecretStorage).not.toHaveBeenCalled()
    expect(mocks.saveSecrets).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(result.current.edits.OPENROUTER_API_KEY).toBe('sk-or-v1-test-key')
  })

  it('switches to a file and saves after consent', async () => {
    mocks.confirmAction.mockResolvedValue(true)
    const { result } = renderDraft({ status: secretStatus() })

    act(() => {
      result.current.onFieldChange('OPENROUTER_API_KEY', { value: 'sk-or-v1-test-key' })
    })

    await act(async () => {
      await result.current.onSave()
    })

    expect(mocks.switchSecretStorage).toHaveBeenCalledWith('file')
    expect(mocks.saveSecrets).toHaveBeenCalledWith({ OPENROUTER_API_KEY: 'sk-or-v1-test-key' })
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Settings saved')
  })

  it('asks before retrying a 409 file-storage-required save', async () => {
    const error = new ApiError({
      status: 409,
      message: 'Confirm file storage before saving keys (file-storage-required)',
    })

    mocks.saveSecrets.mockRejectedValueOnce(error)
    mocks.confirmAction.mockResolvedValue(false)

    const { result } = renderDraft({
      status: secretStatus({ requiresFileConsent: false }),
    })

    act(() => {
      result.current.onFieldChange('OPENROUTER_API_KEY', { value: 'sk-or-v1-test-key' })
    })

    await act(async () => {
      await result.current.onSave()
    })

    expect(mocks.saveSecrets).toHaveBeenCalledTimes(1)
    expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
    expect(mocks.switchSecretStorage).not.toHaveBeenCalled()
    expect(mocks.toastError).not.toHaveBeenCalled()

    mocks.confirmAction.mockResolvedValue(true)
    mocks.saveSecrets.mockRejectedValueOnce(error)

    await act(async () => {
      await result.current.onSave()
    })

    expect(mocks.switchSecretStorage).toHaveBeenCalledWith('file')
    expect(mocks.saveSecrets).toHaveBeenCalledTimes(3)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Settings saved')
  })

  it('blocks saving while keychain access is denied', () => {
    const { result } = renderDraft({
      status: secretStatus({
        denied: true,
        loadError: 'Keychain access was denied or timed out',
        requiresFileConsent: false,
      }),
    })

    act(() => {
      result.current.onFieldChange('OPENROUTER_API_KEY', { value: 'sk-or-v1-test-key' })
    })

    expect(result.current.canSave).toBe(false)
  })
})

describe('settings draft key edits', () => {
  it('does not treat removing an unset key as a key change or show a key modal on a non-key save', async () => {
    const { result } = renderDraft({ status: secretStatus() })

    act(() => {
      result.current.onFieldChange('OPENROUTER_API_KEY', { remove: true })
    })

    expect(result.current.edits).toEqual({})
    expect(result.current.canSave).toBe(false)

    act(() => {
      useGlassStore.getState().setPreviewLevel('light')
    })

    await act(async () => {
      await result.current.onSave()
    })

    expect(mocks.confirmAction).not.toHaveBeenCalled()
    expect(mocks.saveSecrets).not.toHaveBeenCalled()
    expect(mocks.switchSecretStorage).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Settings saved')
  })

  it('keeps restored keys clean until the user edits a field', () => {
    const keys = Object.fromEntries(
      SECRET_NAMES.map((name: SecretName) => {
        return [name, { set: false, source: null, hint: null }]
      }),
    ) as SecretStatus['keys']

    keys.OPENROUTER_API_KEY = { set: true, source: 'keychain', hint: '1234' }

    const { result } = renderDraft({
      status: secretStatus({ keys, requiresFileConsent: false }),
    })

    expect(result.current.edits).toEqual({})
    expect(result.current.canSave).toBe(false)
  })

  it('ignores clearing a field that has no edit', () => {
    const { result } = renderDraft({ status: secretStatus() })

    act(() => {
      result.current.onFieldChange('OPENROUTER_API_KEY', { value: '' })
    })

    expect(result.current.edits).toEqual({})
    expect(result.current.canSave).toBe(false)
  })
})
