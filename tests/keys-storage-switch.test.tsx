// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  KEYCHAIN_LEFTOVER_BUTTON_LABEL,
  KEYCHAIN_LEFTOVER_TOAST,
  KEYCHAIN_MOVED_TOAST,
} from '@/core/keychain-copy'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretStatus } from '@/core/types'
import { KeysStorageSection } from '@/features/settings/KeysStorageSection'

const mocks = vi.hoisted(() => {
  return {
    confirmFileStorage: vi.fn(),
    confirmSystemStorage: vi.fn(),
    switchSecretStorage: vi.fn(),
    resolveSecretAccess: vi.fn(),
    mutate: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
  }
})

vi.mock('@/features/settings/file-storage-confirm', () => {
  return {
    confirmFileStorage: mocks.confirmFileStorage,
    confirmSystemStorage: mocks.confirmSystemStorage,
  }
})

vi.mock('@/lib/api/settings', () => {
  return {
    resolveSecretAccess: mocks.resolveSecretAccess,
    switchSecretStorage: mocks.switchSecretStorage,
  }
})

vi.mock('swr', () => {
  return { mutate: mocks.mutate }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.toastError }
})

vi.mock('sonner', () => {
  return {
    toast: {
      success: mocks.toastSuccess,
      error: mocks.toastError,
    },
  }
})

function statusWith(overrides: Partial<SecretStatus> = {}): SecretStatus {
  const keys = Object.fromEntries(
    SECRET_NAMES.map((name: SecretName) => {
      return [name, { set: false, source: null, hint: null }]
    }),
  ) as SecretStatus['keys']

  return {
    backend: 'keychain',
    loading: false,
    loaded: false,
    isReading: false,
    loadError: null,
    keys,
    probeState: 'has-access',
    prompt: null,
    restoreAvailable: false,
    denied: false,
    requiresFileConsent: false,
    storage: 'system',
    storageChoice: 'system',
    os: 'darwin',
    fileWarning: null,
    leftover: null,
    ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void

  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

function radioWithName(name: RegExp): HTMLElement {
  return screen.getByRole('radio', { name })
}

beforeEach(() => {
  mocks.confirmFileStorage.mockReset()
  mocks.confirmSystemStorage.mockReset()
  mocks.switchSecretStorage.mockReset()
  mocks.resolveSecretAccess.mockReset()
  mocks.mutate.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()

  mocks.mutate.mockResolvedValue(undefined)
  mocks.resolveSecretAccess.mockResolvedValue(statusWith())
})

afterEach(() => {
  cleanup()
})

describe('key storage switch', () => {
  it('shows the confirm before moving and disables the other option during the move', async () => {
    const confirm = deferred<boolean>()
    const move = deferred<SecretStatus>()

    mocks.confirmFileStorage.mockReturnValue(confirm.promise)
    mocks.switchSecretStorage.mockReturnValue(move.promise)

    render(<KeysStorageSection status={statusWith()} isRetrying={false} onRetry={vi.fn()} />)

    fireEvent.click(radioWithName(/Local file/))

    expect(mocks.confirmFileStorage).toHaveBeenCalledTimes(1)
    expect(mocks.switchSecretStorage).not.toHaveBeenCalled()
    expect(screen.queryByText(/Moving keys/)).toBeNull()
    expect(radioWithName(/System keychain/).getAttribute('aria-checked')).toBe('true')
    expect(radioWithName(/Local file/).getAttribute('aria-checked')).toBe('false')

    await act(async () => {
      confirm.resolve(true)
      await confirm.promise
    })

    await waitFor(() => {
      expect(mocks.switchSecretStorage).toHaveBeenCalledWith('file')
    })

    expect(screen.getByText(/Moving keys/)).toBeTruthy()
    expect(radioWithName(/System keychain/).getAttribute('aria-checked')).toBe('true')
    expect(radioWithName(/System keychain/).getAttribute('aria-disabled')).toBe('true')
    expect(radioWithName(/Local file/).getAttribute('aria-disabled')).toBe('true')

    fireEvent.click(radioWithName(/System keychain/))
    expect(mocks.confirmSystemStorage).not.toHaveBeenCalled()

    await act(async () => {
      move.resolve(statusWith({ backend: 'file', storage: 'file', storageChoice: 'file' }))
      await move.promise
    })

    await waitFor(() => {
      expect(screen.queryByText(/Moving keys/)).toBeNull()
    })

    expect(mocks.toastSuccess).toHaveBeenCalledWith(KEYCHAIN_MOVED_TOAST)
  })

  it('cancels without moving or leaving a busy state', async () => {
    mocks.confirmFileStorage.mockResolvedValue(false)

    render(<KeysStorageSection status={statusWith()} isRetrying={false} onRetry={vi.fn()} />)

    fireEvent.click(radioWithName(/Local file/))

    await waitFor(() => {
      expect(mocks.confirmFileStorage).toHaveBeenCalledTimes(1)
    })

    await waitFor(() => {
      expect(radioWithName(/Local file/).getAttribute('aria-disabled')).toBe('false')
    })

    expect(mocks.switchSecretStorage).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(screen.queryByText(/Moving keys/)).toBeNull()
    expect(radioWithName(/System keychain/).getAttribute('aria-checked')).toBe('true')
  })
})

describe('old key copies', () => {
  it('names the old storage and removes the copies there', async () => {
    mocks.switchSecretStorage.mockResolvedValue(statusWith({ loaded: true }))

    render(
      <KeysStorageSection
        status={statusWith({ loaded: true, leftover: 'file' })}
        isRetrying={false}
        onRetry={vi.fn()}
      />,
    )

    expect(screen.getByText(/may still be in the local file/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: KEYCHAIN_LEFTOVER_BUTTON_LABEL }))

    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalledWith(KEYCHAIN_LEFTOVER_TOAST)
    })

    expect(mocks.switchSecretStorage).toHaveBeenCalledWith('system')
  })
})
