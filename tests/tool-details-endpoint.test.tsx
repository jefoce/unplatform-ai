// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EndpointOverviewEntry } from '@/core/api/endpoints'
import type { ToolItemView } from '@/core/feed/grid-item'
import { DetailsPanel } from '@/features/history/details/DetailsPanel'
import type * as EndpointsContextModule from '@/features/shared/endpoints-status-context'
import { useEndpointsSnapshot } from '@/features/shared/endpoints-status-context'

import { imageItem } from './helpers/image-details-fixture'

vi.mock('@/features/shared/endpoints-status-context', async (importOriginal) => {
  const actual = await importOriginal<typeof EndpointsContextModule>()

  return { ...actual, useEndpointsSnapshot: vi.fn() }
})

const mockEndpoints = vi.mocked(useEndpointsSnapshot)

function endpoint(): EndpointOverviewEntry {
  return {
    id: 'endpoint-nvidia',
    label: 'NVIDIA',
    badge: 'NVDA',
    baseUrl: 'http://192.168.50.100:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
    runningJobs: 0,
    status: 'ok',
    videoCount: 1,
    imageCount: 1,
    servesNoModels: false,
    featureWarnings: [],
    skippedModels: [],
    isInstanceReset: false,
    tokenHint: null,
    hasToken: false,
  }
}

const TOOL: ToolItemView = {
  label: 'Smooth motion',
  engine: 'custom',
  engineLine: 'FILM Frame Interpolation',
  endpointId: 'endpoint-nvidia',
  sourceThumbSrc: '',
  sourceLabel: 'from upload',
  settings: [],
  createdAt: '2026-01-01T00:00:00.000Z',
}

beforeEach(() => {
  mockEndpoints.mockReturnValue({ endpoints: [endpoint()], isLoading: false, error: null })
})

afterEach(cleanup)

describe('tool details endpoint', () => {
  it('shows the endpoint label, its badge and no price for a free local endpoint', () => {
    const base = imageItem({ actualUsd: null, estimatedUsd: 0, priceSource: 'unknown' })
    const item = { ...base, tool: TOOL }

    render(<DetailsPanel item={item} />)

    expect(screen.getByText('Endpoint: NVIDIA')).toBeTruthy()
    expect(screen.getByText('NVDA')).toBeTruthy()
    expect(screen.queryByText('Unknown')).toBeNull()
    expect(document.querySelector('[data-price-pill]')).toBeNull()
  })

  it('keeps the endpoint id when the endpoint is not loaded', () => {
    mockEndpoints.mockReturnValue({ endpoints: [], isLoading: true, error: null })
    const base = imageItem({ actualUsd: null, estimatedUsd: 0, priceSource: 'unknown' })
    const item = { ...base, tool: TOOL }

    render(<DetailsPanel item={item} />)

    expect(screen.getByText('Endpoint: endpoint-nvidia')).toBeTruthy()
  })
})
