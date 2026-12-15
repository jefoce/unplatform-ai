import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_TOOLS_FEATURE } from '@/core/protocol/upai-masks'
import type { ProviderInstance } from '@/core/providers/types'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { isDemoMode } from '../../config/mock-mode'
import { demoCustomEndpoint } from '../../demo/fixtures'
import { customMockFixtures } from './custom-fixtures'
import {
  getMockToolError as getMockToolErrorState,
  mockReachable,
  mockServesEmpty,
} from './custom-mock-state'
import { type CustomMockCatalog, customMockCatalog, customMockScenario } from './custom-models'

const MOCK_BASE_URL = 'http://mock.invalid'

const DEMO_INSTANCE_ID = 'demo-comfy'

/**
 * Error that mock tool runs fail with, or null.
 */
export function getMockToolError(): string | null {
  return getMockToolErrorState()
}

/**
 * Demo instances for dev and e2e.
 * Every job state is reachable from one of them.
 */
export function customMockInstances(): readonly ProviderInstance[] {
  if (isDemoMode()) {
    const endpoint = demoCustomEndpoint()

    if (isNil(endpoint)) {
      return []
    }

    return [{ id: DEMO_INSTANCE_ID, kind: 'custom', label: endpoint.title, badge: endpoint.badge }]
  }

  return [
    { id: 'mock-ready', kind: 'custom', label: 'Mock ComfyUI', badge: 'CU1' },
    { id: 'mock-stale', kind: 'custom', label: 'Mock stale workflow', badge: 'CU2' },
    { id: 'mock-invalid', kind: 'custom', label: 'Mock invalid workflow', badge: 'CU3' },
    { id: 'mock-unreachable', kind: 'custom', label: 'Mock offline endpoint', badge: 'CU4' },
  ]
}

/**
 * Catalog for one demo instance. A dev override wins over the id suffix.
 */
export function customMockCatalogForInstance(instanceId: string): CustomMockCatalog {
  if (mockServesEmpty(instanceId)) {
    return customMockCatalog({ scenario: 'empty' })
  }

  const isReachableOverride = mockReachable(instanceId)

  if (isReachableOverride === false) {
    return customMockCatalog({ scenario: 'unreachable' })
  }

  if (isReachableOverride === true) {
    return customMockCatalog({ scenario: 'ready' })
  }

  return customMockCatalog({ scenario: customMockScenario({ instanceId }) })
}

/** Demo endpoints, shaped like saved ones so Settings and submit share one path. */
export function customMockEndpoints(): readonly CustomEndpoint[] {
  return customMockInstances().map(customMockEndpoint)
}

export function customMockEndpoint(instance: ProviderInstance): CustomEndpoint {
  const health = customMockFixtures().health

  return {
    id: instance.id,
    label: instance.label,
    badge: instance.badge ?? 'CU',
    baseUrl: MOCK_BASE_URL,
    enabled: true,
    pricing: { mode: 'free', usd: 0 },
    instanceId: instance.id,
    lastHealth: {
      protocol: health.protocol,
      serverVersion: health.server_version,
      maxRunning: health.max_running,
      lanAllowed: health.lan_allowed,
      authRequired: health.auth_required,
      maxUploadBytes: health.max_upload_bytes,
      resultDelete: health.result_delete === true,
      features: [MASK_TOOLS_FEATURE],
      featureWarnings: health.feature_warnings,
      checkedAt: new Date().toISOString(),
    },
  }
}
