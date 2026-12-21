import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, vi } from 'vitest'

import { useSettingsStore } from '@/features/settings/settings-store'
import { SettingsModal } from '@/features/settings/SettingsModal'
import { useGlassStore } from '@/lib/glass-store'
import { useUpdateStore } from '@/lib/update-store'

const mocks = vi.hoisted(() => {
  return {
    fetchEngineDevice: vi.fn(),
    saveEngineDevice: vi.fn(),
    saveSecrets: vi.fn(),
    setAutoCheck: vi.fn(),
    confirmAction: vi.fn(),
    reset: vi.fn(),
    clear: vi.fn(),
  }
})

/**
 * Returns the shared mock functions for assertions.
 */
export function getModalMocks() {
  return mocks
}

vi.mock('@/lib/api/catalog', () => {
  return { refreshCatalog: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/credits', () => {
  return {
    fetchCredits: vi.fn(async () => {}),
    refreshCredits: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/api/remote', () => {
  return { refreshRemoteStatus: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/endpoints', () => {
  return {
    clearEndpointTests: mocks.clear,
    refreshEndpoints: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/api/settings', () => {
  return {
    fetchEngineDevice: mocks.fetchEngineDevice,
    saveEngineDevice: mocks.saveEngineDevice,
    saveSecrets: mocks.saveSecrets,
    resolveSecretAccess: vi.fn(async () => {}),
    switchSecretStorage: vi.fn(async () => {}),
  }
})

vi.mock('@/features/settings/use-endpoints-draft', () => {
  return {
    useEndpointsDraft: () => {
      return {
        rows: [],
        nextBadge: 'CU2',
        isLoading: false,
        isDirty: false,
        isValid: true,
        onAdd: vi.fn(),
        onChange: vi.fn(),
        onTest: vi.fn(),
        onSave: vi.fn(async () => {}),
        reset: mocks.reset,
      }
    },
  }
})

vi.mock('@/features/settings/use-secret-actions', () => {
  return {
    useSecretActions: () => {
      return {
        results: {},
        testing: null,
        isRetrying: false,
        onTest: vi.fn(),
        onRetry: vi.fn(),
        resetResults: vi.fn(),
      }
    },
  }
})

vi.mock('@/features/settings/use-secrets', () => {
  return {
    backendNote: () => {
      return null
    },
    useSecrets: () => {
      return { status: undefined }
    },
    useSettingsPrompt: vi.fn(),
  }
})

vi.mock('@/features/settings/SettingsBody', () => {
  return {
    SettingsBody: () => {
      return null
    },
  }
})

vi.mock('@/lib/platform', () => {
  return { platform: { setAutoCheck: mocks.setAutoCheck } }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('@/lib/notify', () => {
  return { toastError: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

function SwrWrapper(props: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
        dedupingInterval: 0,
      }}
    >
      {props.children}
    </SWRConfig>
  )
}

/**
 * Renders the settings modal with a fresh SWR cache and mocked saves.
 */
export function renderSettings() {
  return render(
    <SwrWrapper>
      <SettingsModal appSection={<div data-testid="app-section" />} />
    </SwrWrapper>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.dataset.os = 'other'

  mocks.fetchEngineDevice.mockReset()
  mocks.saveEngineDevice.mockReset()
  mocks.saveSecrets.mockReset()
  mocks.setAutoCheck.mockReset()
  mocks.confirmAction.mockReset()
  mocks.reset.mockReset()
  mocks.clear.mockReset()

  mocks.fetchEngineDevice.mockResolvedValue({ device: 'auto' })

  mocks.saveEngineDevice.mockImplementation((setting: unknown) => {
    return Promise.resolve(setting)
  })

  mocks.saveSecrets.mockResolvedValue(undefined)
  mocks.setAutoCheck.mockResolvedValue(undefined)
  mocks.confirmAction.mockResolvedValue(false)

  useGlassStore.setState({ level: 'full', previewLevel: null, isFallback: false })
  useSettingsStore.setState({ open: true, section: 'openrouter' })

  useUpdateStore.setState({
    appInfo: {
      version: '0.6.1',
      installKind: 'macos',
      autoCheck: true,
      lastCheck: null,
    },
    status: 'idle',
    update: null,
    progress: null,
    error: null,
    isDismissed: false,
    lastCheck: null,
    autoCheckDraft: null,
  })
})

afterEach(() => {
  cleanup()
})
