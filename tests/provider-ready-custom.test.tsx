// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EndpointOverviewEntry } from '@/core/api/endpoints'
import type { HistoryFacetKind } from '@/core/history-facets'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { useSecrets } from '@/features/settings/use-secrets'
import { EndpointsStatusProvider } from '@/features/shared/endpoints-status-context'
import { useCatalog } from '@/lib/api/catalog'
import { useCredits } from '@/lib/api/credits'
import type * as EndpointsStatusModule from '@/lib/api/endpoints-status'
import { hasReadyEndpoint, useEndpointsStatus } from '@/lib/api/endpoints-status'

import { CATALOG_STALE_REASON, type CatalogEntry, catalogEntryReason } from '../src/core/catalog'

vi.mock('@/features/settings/use-secrets', () => {
  return { useSecrets: vi.fn() }
})

vi.mock('@/lib/api/credits', () => {
  return { useCredits: vi.fn() }
})

vi.mock('@/lib/api/catalog', () => {
  return { useCatalog: vi.fn() }
})

vi.mock('@/lib/api/endpoints-status', async (importOriginal) => {
  const actual = await importOriginal<typeof EndpointsStatusModule>()

  return { ...actual, useEndpointsStatus: vi.fn() }
})

const mockSecrets = vi.mocked(useSecrets)
const mockCredits = vi.mocked(useCredits)
const mockCatalog = vi.mocked(useCatalog)
const mockEndpoints = vi.mocked(useEndpointsStatus)

const STALE_REASON = CATALOG_STALE_REASON
const KEY_REASON = 'Add your OpenRouter key in Settings.'

function Wrapper(props: { children: ReactNode }) {
  const { children } = props

  return <EndpointsStatusProvider>{children}</EndpointsStatusProvider>
}

function renderReady(presetId: string, kind: HistoryFacetKind) {
  return renderHook(
    () => {
      return useProviderReady(presetId, kind)
    },
    { wrapper: Wrapper },
  )
}

function endpoint(overrides: Partial<EndpointOverviewEntry> = {}): EndpointOverviewEntry {
  return {
    id: 'cu1',
    label: 'Studio PC',
    badge: 'CU1',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
    runningJobs: 0,
    status: 'ok',
    videoCount: 2,
    imageCount: 2,
    servesNoModels: false,
    featureWarnings: [],
    skippedModels: [],
    isInstanceReset: false,
    tokenHint: null,
    hasToken: false,
    ...overrides,
  }
}

function customEntry(overrides: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    modelId: 'wan22',
    presetId: 'custom.cu1.wan22',
    provider: 'custom',
    status: 'available',
    reason: null,
    pricing: null,
    source: {
      kind: 'custom',
      instanceId: 'cu1',
      badge: 'CU1',
      workflowName: 'Wan',
      local: true,
    },
    ...overrides,
  }
}

function setCatalog(entries: CatalogEntry[], isLoading = false): void {
  mockCatalog.mockReturnValue({
    catalog: {
      entries,
      fetchedAt: '2026-01-01T00:00:00.000Z',
      toolModelPresetIds: [],
      endpointNotices: [],
    },
    isLoading,
    isValidating: false,
  })
}

function setKey(isSet: boolean): void {
  mockSecrets.mockReturnValue({
    status: {
      backend: 'keychain',
      loading: false,
      loadError: null,
      keys: { OPENROUTER_API_KEY: { set: isSet, source: null, hint: null } },
    },
  } as unknown as ReturnType<typeof useSecrets>)
}

beforeEach(() => {
  mockCredits.mockReturnValue({ credits: null } as unknown as ReturnType<typeof useCredits>)
  setCatalog([])
  mockEndpoints.mockReturnValue({ endpoints: [], isLoading: false, error: null })
  setKey(false)
})

afterEach(() => {
  cleanup()
})

/* eslint-disable-next-line max-lines-per-function -- cases stay in one suite */
describe('ready gate', () => {
  it('stays closed without a key or a healthy endpoint', () => {
    const { result } = renderReady('wan-3.0', 'video')

    expect(result.current.isReady).toBe(false)
    expect(result.current.reason).toBe(KEY_REASON)
  })

  it('opens with one healthy custom endpoint and no OpenRouter key', () => {
    mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })
    setCatalog([customEntry()])

    const { result } = renderReady('custom.cu1.wan22', 'video')

    expect(hasReadyEndpoint([endpoint()], 'video')).toBe(true)
    expect(result.current.isReady).toBe(true)
    expect(result.current.reason).toBeNull()
  })

  it('reports the endpoint while the boot probe is checking', () => {
    mockEndpoints.mockReturnValue({
      endpoints: [endpoint({ status: 'checking' })],
      isLoading: false,
      error: null,
    })

    setCatalog([customEntry({ status: 'unverified' })])

    const { result } = renderReady('custom.cu1.wan22', 'video')

    expect(result.current.isEndpointChecking).toBe(true)
  })

  it('stops checking once the endpoint is ok', () => {
    mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })
    setCatalog([customEntry()])

    const { result } = renderReady('custom.cu1.wan22', 'video')

    expect(result.current.isEndpointChecking).toBe(false)
  })

  it('requires an image model for the image tab', () => {
    mockEndpoints.mockReturnValue({
      endpoints: [endpoint({ videoCount: 2, imageCount: 0 })],
      isLoading: false,
      error: null,
    })

    setCatalog([customEntry({ presetId: 'custom.cu1.image' })])

    const { result } = renderReady('custom.cu1.image', 'image')

    expect(result.current.isReady).toBe(false)
  })

  it('reports an unreachable model before the key', () => {
    mockEndpoints.mockReturnValue({
      endpoints: [endpoint({ status: 'unreachable' })],
      isLoading: false,
      error: null,
    })

    setCatalog([customEntry({ status: 'unverified' })])

    const { result } = renderReady('custom.cu1.wan22', 'video')

    expect(result.current.reason).toBe('ComfyUI is not reachable.')
  })

  it('reports an invalid workflow with its reason', () => {
    mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })

    const reason = 'This workflow cannot run in ComfyUI.'

    setCatalog([customEntry({ status: 'invalid', reason })])

    const { result } = renderReady('custom.cu1.wan22', 'video')

    expect(result.current.isReady).toBe(false)
    expect(result.current.reason).toBe(reason)
  })

  it('runs a stale workflow and keeps its warning in the picker row', () => {
    mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })

    const entry = customEntry({ reason: STALE_REASON })

    setCatalog([entry])

    const { result } = renderReady('custom.cu1.wan22', 'video')

    expect(result.current.isReady).toBe(true)
    expect(result.current.reason).toBeNull()
    expect(catalogEntryReason(entry)).toBe(STALE_REASON)
  })

  it('keeps the stale row warning until the same model turns ready', () => {
    mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })

    const stale = customEntry({ reason: STALE_REASON })
    const ready = customEntry()

    setCatalog([stale])

    const { result, rerender } = renderReady('custom.cu1.wan22', 'video')

    expect(result.current.isReady).toBe(true)
    expect(catalogEntryReason(stale)).toBe(STALE_REASON)

    setCatalog([ready])
    rerender()

    expect(result.current.isReady).toBe(true)
    expect(result.current.reason).toBeNull()
    expect(catalogEntryReason(ready)).toBeNull()
  })

  it('reports a custom preset gone from the catalog and closes Generate', () => {
    mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })
    setCatalog([])

    const { result } = renderReady('custom.cu1.gone', 'video')

    expect(result.current.isReady).toBe(false)
    expect(result.current.reason).toBe('This workflow is gone from ComfyUI.')
  })

  it('reports a keychain read failure instead of a missing key', () => {
    mockSecrets.mockReturnValue({
      status: {
        backend: 'keychain',
        loading: false,
        loadError: 'Keychain unavailable. Unlock it and retry.',
        keys: { OPENROUTER_API_KEY: { set: false, source: null, hint: null } },
      },
    } as unknown as ReturnType<typeof useSecrets>)

    const { result } = renderReady('wan-3.0', 'video')

    expect(result.current.isReady).toBe(false)
    expect(result.current.reason).toBe('Keychain unavailable. Unlock it and retry.')
  })
})
