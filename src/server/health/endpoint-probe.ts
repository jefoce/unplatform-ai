import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { CUSTOM_CHECK_TIMEOUT_MS } from '@/core/constants'
import type { TestResult } from '@/core/types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { getEndpoint, getEndpointsSync } from '../providers/custom/endpoint-source'
import { runHealthProbe } from '../providers/custom/health'
import { customMockCatalogForInstance } from '../providers/mock/custom-mock'
import { isCapacityExpired } from './endpoint-capacity'
import {
  endpointPhase,
  isEndpointUsable,
  recordHealthFailure,
  recordHealthOk,
  registerEndpointHealthListener,
} from './endpoint-health'
import { noteEndpointInstance } from './endpoint-instance'
import { getHealth, isHealthFresh } from './health-store'

/**
 * True only for an ok state inside the health max age.
 */
function hasFreshOkHealth(endpointId: string): boolean {
  const health = getHealth(endpointId)

  if (isNil(health)) {
    return false
  }

  return health.state === 'ok' && isHealthFresh(health) && !isCapacityExpired(endpointId)
}

/**
 * Waits up to `timeoutMs` only while the boot probe has no result yet.
 * A stale or offline state is reprobed once before the answer.
 */
export async function awaitEndpointUsable(
  endpointId: string,
  timeoutMs: number = CUSTOM_CHECK_TIMEOUT_MS,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs

  while (endpointPhase(endpointId) === 'checking' && Date.now() < deadline) {
    await delay(100)
  }

  if (hasFreshOkHealth(endpointId)) {
    return true
  }

  if (endpointPhase(endpointId) === 'checking') {
    return false
  }

  await checkEndpoint(endpointId)

  return isEndpointUsable(endpointId)
}

/** Probes every enabled endpoint once, in parallel. */
export async function probeEnabledEndpoints(): Promise<void> {
  registerEndpointHealthListener()

  const endpoints = getEndpointsSync().filter((endpoint) => {
    return endpoint.enabled
  })

  if (isCustomEndpointMockMode()) {
    for (const endpoint of endpoints) {
      if (customMockCatalogForInstance(endpoint.id).isReachable) {
        recordHealthOk(endpoint.id)
      } else {
        recordHealthFailure({
          endpointId: endpoint.id,
          status: 'unreachable',
          message: CATALOG_UNREACHABLE_REASON,
        })
      }
    }

    return
  }

  await Promise.all(
    endpoints.map((endpoint) => {
      return checkEndpoint(endpoint.id)
    }),
  )
}

/** Fresh protocol check for Settings and the Generate gate. */
export async function checkEndpoint(endpointId: string): Promise<TestResult> {
  registerEndpointHealthListener()
  const endpoint = await getEndpoint(endpointId)

  if (isNil(endpoint)) {
    return { ok: false, error: 'Endpoint removed' }
  }

  const probe = await runHealthProbe(endpoint)

  if (!probe.ok) {
    return { ok: false, error: probe.error.storedMessage }
  }

  await noteEndpointInstance({ endpointId, instanceId: probe.health.instance_id })

  return { ok: true, label: `${probe.health.server} ${probe.health.server_version}` }
}
