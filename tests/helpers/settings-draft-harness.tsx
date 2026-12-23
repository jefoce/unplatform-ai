import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { beforeEach, vi } from 'vitest'

import type { EngineDeviceSetting } from '@/core/settings/engine-device'
import type { SecretStatus } from '@/core/types'
import { useSettingsDraft } from '@/features/settings/use-settings-draft'
import { useGlassStore } from '@/lib/glass-store'
import { useUpdateStore } from '@/lib/update-store'

const mocks = vi.hoisted(() => {
  return {
    fetchEngineDevice: vi.fn(),
    saveEngineDevice: vi.fn(),
    saveSecrets: vi.fn(),
    switchSecretStorage: vi.fn(),
    resolveSecretAccess: vi.fn(),
    setAutoCheck: vi.fn(),
    confirmAction: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    reset: vi.fn(),
    clear: vi.fn(),
  }
})

/**
 * Returns the shared mock functions for assertions.
 */
export function getDraftMocks() {
  return mocks
}

vi.mock('@/lib/api/catalog', () => {
  return { refreshCatalog: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: vi.fn(async () => {}) }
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
    switchSecretStorage: mocks.switchSecretStorage,
    resolveSecretAccess: mocks.resolveSecretAccess,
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

vi.mock('@/lib/platform', () => {
  return { platform: { setAutoCheck: mocks.setAutoCheck } }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.toastError }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.toastSuccess, error: vi.fn() } }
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

function setSavedAutoCheck(isOn: boolean): void {
  useUpdateStore.setState({
    appInfo: {
      version: '0.6.1',
      installKind: 'macos',
      autoCheck: isOn,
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
}

/**
 * Renders the settings draft hook with a fresh SWR cache and mocked saves.
 */
interface RenderDraftOptions {
  closeSettings?: () => void
  status?: SecretStatus
}

export function renderDraft(options: RenderDraftOptions = {}) {
  const closeSettings = options.closeSettings ?? vi.fn()

  const hook = renderHook(
    () => {
      return useSettingsDraft({
        status: options.status,
        mock: true,
        isOpen: true,
        closeSettings,
      })
    },
    { wrapper: SwrWrapper },
  )

  return { result: hook.result, closeSettings }
}

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.dataset.os = 'other'

  mocks.fetchEngineDevice.mockReset()
  mocks.saveEngineDevice.mockReset()
  mocks.saveSecrets.mockReset()
  mocks.switchSecretStorage.mockReset()
  mocks.resolveSecretAccess.mockReset()
  mocks.setAutoCheck.mockReset()
  mocks.confirmAction.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
  mocks.reset.mockReset()
  mocks.clear.mockReset()

  mocks.fetchEngineDevice.mockResolvedValue({ device: 'auto' })

  mocks.saveEngineDevice.mockImplementation((setting: EngineDeviceSetting) => {
    return Promise.resolve(setting)
  })

  mocks.saveSecrets.mockResolvedValue(undefined)
  mocks.switchSecretStorage.mockResolvedValue(undefined)
  mocks.resolveSecretAccess.mockResolvedValue(undefined)
  mocks.setAutoCheck.mockResolvedValue(undefined)
  mocks.confirmAction.mockResolvedValue(false)

  useGlassStore.setState({ level: 'full', previewLevel: null, isFallback: false })
  setSavedAutoCheck(true)
})
