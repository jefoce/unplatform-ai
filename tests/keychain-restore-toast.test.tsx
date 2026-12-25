// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretStatus } from '@/core/types'
import { KeychainAccessModal } from '@/features/settings/KeychainAccessModal'
import { RestoreKeysModal } from '@/features/settings/RestoreKeysModal'

const mocks = vi.hoisted(() => {
  return {
    useSecrets: vi.fn(),
    resolveSecretAccess: vi.fn(),
    switchSecretStorage: vi.fn(),
    confirmAction: vi.fn(),
    toastSuccess: vi.fn(),
    openExternal: vi.fn(),
  }
})

vi.mock('@/features/settings/use-secrets', () => {
  return { useSecrets: mocks.useSecrets }
})

vi.mock('@/lib/api/settings', () => {
  return {
    resolveSecretAccess: mocks.resolveSecretAccess,
    switchSecretStorage: mocks.switchSecretStorage,
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('@/lib/notify', () => {
  return { toastError: vi.fn() }
})

vi.mock('@/lib/platform', () => {
  return { platform: { openExternal: mocks.openExternal } }
})

vi.mock('sonner', () => {
  return {
    toast: {
      warning: vi.fn(),
      success: mocks.toastSuccess,
      error: vi.fn(),
    },
  }
})

function statusWith(overrides: Partial<SecretStatus>): SecretStatus {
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
    probeState: 'needs-access',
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

beforeEach(() => {
  mocks.useSecrets.mockReset()
  mocks.resolveSecretAccess.mockReset()
  mocks.switchSecretStorage.mockReset()
  mocks.confirmAction.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.openExternal.mockReset()

  mocks.resolveSecretAccess.mockResolvedValue(statusWith({}))

  mocks.switchSecretStorage.mockResolvedValue(
    statusWith({ storage: 'file', storageChoice: 'file' }),
  )

  mocks.confirmAction.mockResolvedValue(false)
  mocks.openExternal.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('restore toast', () => {
  it('does not show Keys restored after Continue finishes reading', async () => {
    mocks.useSecrets.mockReturnValue({
      status: statusWith({
        prompt: {
          kind: 'explain',
          os: 'darwin',
          names: ['OPENROUTER_API_KEY'],
          keyType: 'system',
        },
      }),
    })

    const view = render(
      <>
        <KeychainAccessModal />
        <RestoreKeysModal />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))

    await waitFor(() => {
      expect(mocks.resolveSecretAccess).toHaveBeenCalledWith('continue')
    })

    mocks.useSecrets.mockReturnValue({
      status: statusWith({ prompt: null, loading: true, isReading: true }),
    })

    view.rerender(
      <>
        <KeychainAccessModal />
        <RestoreKeysModal />
      </>,
    )

    mocks.useSecrets.mockReturnValue({
      status: statusWith({ prompt: null, loading: false, isReading: false, loaded: true }),
    })

    view.rerender(
      <>
        <KeychainAccessModal />
        <RestoreKeysModal />
      </>,
    )

    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })

  it('shows Keys restored only after Restore finishes reading', async () => {
    mocks.useSecrets.mockReturnValue({
      status: statusWith({
        restoreAvailable: true,
        prompt: { kind: 'restore', os: 'darwin', names: ['OPENROUTER_API_KEY'], keyType: 'system' },
      }),
    })

    const view = render(<RestoreKeysModal />)

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))

    await waitFor(() => {
      expect(mocks.resolveSecretAccess).toHaveBeenCalledWith('restore')
    })

    mocks.useSecrets.mockReturnValue({
      status: statusWith({ prompt: null, loading: true, isReading: true }),
    })

    view.rerender(<RestoreKeysModal />)

    mocks.useSecrets.mockReturnValue({
      status: statusWith({ prompt: null, loading: false, isReading: false, loaded: true }),
    })

    view.rerender(<RestoreKeysModal />)

    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalledWith('Keys restored')
    })
  })
})
