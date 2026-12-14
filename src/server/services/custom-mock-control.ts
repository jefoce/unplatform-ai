import 'server-only'

import { isNil } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'

import {
  clearMockReachability,
  setMockReachable,
  setMockServesEmpty,
} from '../providers/mock/custom-mock-state'
import {
  forgetEndpointHealth,
  probeEnabledEndpoints,
  recordHealthFailure,
  recordHealthOk,
} from './endpoint-health'
import { clearModelCatalog } from './model-catalog'

interface SetMockEndpointReachableParams {
  id: string
  isReachable?: boolean
  isChecking: boolean
  isEmpty?: boolean
}

/**
 * Applies a demo reachability switch and keeps health and the catalog in sync.
 */
export function setMockEndpointReachable(params: SetMockEndpointReachableParams): void {
  const { id, isReachable, isChecking, isEmpty } = params

  if (!isNil(isEmpty)) {
    setMockServesEmpty(id, isEmpty)
  }

  if (!isNil(isReachable)) {
    setMockReachable(id, isReachable)
  }

  if (isChecking) {
    forgetEndpointHealth(id)
  } else if (isReachable === true || isEmpty === true) {
    recordHealthOk(id)
  } else if (isReachable === false) {
    recordHealthFailure({
      endpointId: id,
      status: 'unreachable',
      message: CATALOG_UNREACHABLE_REASON,
    })
  }

  clearModelCatalog()
}

/**
 * Restores every demo endpoint to its default reachability.
 * Dev and e2e only.
 */
export async function resetMockReachability(): Promise<void> {
  clearMockReachability()
  clearModelCatalog()
  await probeEnabledEndpoints()
}
