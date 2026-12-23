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
    toastWarning: vi.fn(),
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
      warning: mocks.toastWarning,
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
    ...overrides,
  }
}

beforeEach(() => {
  mocks.useSecrets.mockReset()
  mocks.resolveSecretAccess.mockReset()
  mocks.switchSecretStorage.mockReset()
  mocks.confirmAction.mockReset()
  mocks.toastWarning.mockReset()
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

describe('keychain access modal', () => {
  it('shows the OS dialog copy and cancels on Escape without reading', async () => {
    mocks.useSecrets.mockReturnValue({
      status: statusWith({
        os: 'win32',
        prompt: { kind: 'explain', os: 'win32', names: ['OPENROUTER_API_KEY'], keyType: 'system' },
      }),
    })

    render(<KeychainAccessModal />)

    expect(screen.getByText('unplatform-ai › OPENROUTER_API_KEY')).toBeTruthy()
    expect(screen.getByText('Credential Manager never prompts.')).toBeTruthy()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(mocks.resolveSecretAccess).toHaveBeenCalledWith('not-now')
    })

    expect(mocks.resolveSecretAccess).not.toHaveBeenCalledWith('continue')
    expect(mocks.toastWarning).toHaveBeenCalledTimes(1)
  })

  it('continues with a real read when the explain modal is confirmed', async () => {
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

    render(<KeychainAccessModal />)

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))

    await waitFor(() => {
      expect(mocks.resolveSecretAccess).toHaveBeenCalledWith('continue')
    })

    expect(mocks.resolveSecretAccess).toHaveBeenCalledTimes(1)
  })

  it('hides the modal when the probe passed', () => {
    mocks.useSecrets.mockReturnValue({ status: statusWith({ probeState: 'has-access' }) })

    render(<KeychainAccessModal />)

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('keychain access modal states', () => {
  it('shows the waiting state with Continue busy and Not now clickable', () => {
    mocks.useSecrets.mockReturnValue({
      status: statusWith({
        loading: true,
        isReading: true,
        os: 'darwin',
        prompt: {
          kind: 'explain',
          os: 'darwin',
          names: ['OPENROUTER_API_KEY'],
          keyType: 'system',
        },
      }),
    })

    render(<KeychainAccessModal />)

    expect(screen.getByText('Waiting for macOS. Answer the system dialog.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Continue/ }).getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('button', { name: 'Not now' }).hasAttribute('disabled')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the modal open in the denied state after Deny', async () => {
    const prompt = {
      kind: 'explain' as const,
      os: 'darwin',
      names: ['OPENROUTER_API_KEY'],
      keyType: 'system' as const,
    }

    mocks.useSecrets.mockReturnValue({ status: statusWith({ prompt }) })
    const view = render(<KeychainAccessModal />)

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))

    await waitFor(() => {
      expect(mocks.resolveSecretAccess).toHaveBeenCalledWith('continue')
    })

    mocks.useSecrets.mockReturnValue({
      status: statusWith({
        denied: true,
        prompt: null,
        loadError: 'Keychain access was denied or timed out',
      }),
    })

    view.rerender(<KeychainAccessModal />)

    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Keychain access was denied')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Use a file instead' })).toBeTruthy()
  })
})

describe('restore keys modal', () => {
  it('restores keys from the keychain prompt', async () => {
    mocks.useSecrets.mockReturnValue({
      status: statusWith({
        restoreAvailable: true,
        prompt: { kind: 'restore', os: 'darwin', names: ['OPENROUTER_API_KEY'], keyType: 'system' },
      }),
    })

    render(<RestoreKeysModal />)

    expect(
      screen.getAllByRole('heading', { name: 'Restore keys from your Keychain?' }).length,
    ).toBeGreaterThan(0)

    expect(screen.getByText('unplatform-ai › OPENROUTER_API_KEY')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))

    await waitFor(() => {
      expect(mocks.resolveSecretAccess).toHaveBeenCalledWith('restore')
    })
  })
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
