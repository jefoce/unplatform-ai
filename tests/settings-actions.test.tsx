// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import { ModelRow } from '@/features/models/model-row'
import type { EndpointRowDraft } from '@/features/settings/endpoint-draft'
import { EndpointRow } from '@/features/settings/EndpointRow'
import { AppSection } from '@/features/updates/AppSection'
import { useUpdateStore } from '@/lib/update-store'

const mocks = vi.hoisted(() => {
  return {
    checkUpdate: vi.fn(),
    installUpdate: vi.fn(),
    openReleasePage: vi.fn(),
    openExternal: vi.fn(),
    confirmAction: vi.fn(),
  }
})

vi.mock('@/lib/platform', () => {
  return {
    platform: {
      checkUpdate: mocks.checkUpdate,
      installUpdate: mocks.installUpdate,
      openReleasePage: mocks.openReleasePage,
      openExternal: mocks.openExternal,
      setAutoCheck: vi.fn(async () => {}),
      openLicense: vi.fn(async () => {}),
      openNotices: vi.fn(async () => {}),
      openThirdPartyLicenses: vi.fn(async () => {}),
    },
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('@/lib/notify', () => {
  return { toastError: vi.fn() }
})

vi.mock('sonner', () => {
  return {
    toast: Object.assign(vi.fn(), {
      loading: vi.fn(),
      error: vi.fn(),
      dismiss: vi.fn(),
      success: vi.fn(),
    }),
  }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const UPDATE = { version: '0.3.0', notes: 'Fixes', date: null }

const MODEL: ModelInstallView = {
  id: 'restore-faces',
  toolRole: 'restore',
  title: 'Faces',
  tier: null,
  floor: 0,
  license: { id: 'mit', url: 'https://example.com/license' },
  licenseNotice: null,
  state: 'installed',
  bytesOnDisk: 1,
  totalBytes: 1,
  error: null,
  errorKind: null,
}

function endpointRow(): EndpointRowDraft {
  return {
    key: 'row-1',
    id: '11111111-1111-4111-8111-111111111111',
    label: 'Studio',
    badge: 'CU1',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    isInstanceReset: false,
    lastHealth: null,
    videoCount: 0,
    imageCount: 0,
    servesNoModels: false,
    featureWarnings: [],
    skippedModels: [],
    runningJobs: 0,
    status: 'unknown',
    tokenValue: '',
    isTokenRemoved: false,
    hasToken: false,
    tokenHint: null,
    isExpanded: true,
    isRemoved: false,
    isTesting: false,
    test: null,
  }
}

function savedAppInfo(installKind: 'macos' | 'linux-package') {
  return { version: '0.6.1', installKind, autoCheck: true, lastCheck: null }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  mocks.checkUpdate.mockReset()
  mocks.installUpdate.mockReset()
  mocks.openReleasePage.mockReset()
  mocks.openExternal.mockReset()
  mocks.confirmAction.mockReset()
  mocks.checkUpdate.mockResolvedValue(null)
  mocks.installUpdate.mockResolvedValue({ cancelled: true })
  mocks.openReleasePage.mockResolvedValue(undefined)
  mocks.confirmAction.mockResolvedValue(true)

  useUpdateStore.setState({
    appInfo: savedAppInfo('macos'),
    status: 'available',
    update: UPDATE,
    progress: null,
    error: null,
    isDismissed: false,
    lastCheck: null,
    autoCheckDraft: false,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('settings actions stay immediate', () => {
  it('checks for updates without saving the draft', async () => {
    render(<AppSection />)

    fireEvent.click(screen.getByRole('button', { name: 'Check now' }))

    await waitFor(() => {
      expect(mocks.checkUpdate).toHaveBeenCalledTimes(1)
    })
  })

  it('installs an update without saving the draft', async () => {
    render(<AppSection />)

    fireEvent.click(screen.getByRole('button', { name: 'Install and restart' }))

    await waitFor(() => {
      expect(mocks.installUpdate).toHaveBeenCalledTimes(1)
    })
  })

  it('downloads the installer on linux-package immediately', () => {
    useUpdateStore.setState({ appInfo: savedAppInfo('linux-package') })

    render(<AppSection />)

    fireEvent.click(screen.getByRole('button', { name: 'Download' }))

    expect(mocks.openReleasePage).toHaveBeenCalledTimes(1)
  })

  it('deletes an installed model after one confirm', async () => {
    const onDelete = vi.fn(async () => {})

    render(<ModelRow model={MODEL} onDownload={vi.fn()} onDelete={onDelete} />)

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith(MODEL.id)
    })

    expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
  })

  it('updates an outdated model immediately', () => {
    const onDownload = vi.fn()

    render(
      <ModelRow
        model={{ ...MODEL, state: 'outdated' }}
        onDownload={onDownload}
        onDelete={vi.fn(async () => {})}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Update' }))

    expect(onDownload).toHaveBeenCalledWith({ ...MODEL, state: 'outdated' })
  })

  it('downloads an absent model immediately', () => {
    const onDownload = vi.fn()

    render(
      <ModelRow
        model={{ ...MODEL, state: 'absent' }}
        onDownload={onDownload}
        onDelete={vi.fn(async () => {})}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Download' }))

    expect(onDownload).toHaveBeenCalledWith({ ...MODEL, state: 'absent' })
  })

  it('tests an endpoint immediately', () => {
    const onTest = vi.fn()
    const row = endpointRow()

    render(<EndpointRow row={row} rows={[row]} onChange={vi.fn()} onTest={onTest} />)

    fireEvent.click(screen.getByRole('button', { name: 'Test' }))

    expect(onTest).toHaveBeenCalledWith(row.key)
  })
})
