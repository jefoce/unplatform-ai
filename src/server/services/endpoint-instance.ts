import 'server-only'

import { isNil } from 'lodash-es'

import { didEndpointInstanceChange } from '@/core/endpoints'
import { isNonEmptyString } from '@/core/guards'

import { getEndpointSync } from '../providers/custom/endpoint-source'
import { clearEndpointInstanceReset, updateEndpointInstance } from '../repos/endpoints'

export interface NoteEndpointInstanceParams {
  endpointId: string
  instanceId: string | null
}

/**
 * Saves a pack instance id from health and marks a reset when it changed.
 */
export async function noteEndpointInstance(params: NoteEndpointInstanceParams): Promise<boolean> {
  const { endpointId, instanceId } = params

  if (!isNonEmptyString(instanceId)) {
    return false
  }

  const endpoint = getEndpointSync(endpointId)

  if (isNil(endpoint) || endpoint.instanceId === instanceId) {
    return false
  }

  const didReset = didEndpointInstanceChange(endpoint.instanceId, instanceId)

  await updateEndpointInstance({
    endpointId,
    instanceId,
    isInstanceReset: didReset || endpoint.instanceReset === true,
  })

  return didReset
}

export interface SettleEndpointTestResetParams {
  endpointId: string
  didReset: boolean
  hasModels: boolean
}

/**
 * Keeps the reset notice while an endpoint serves no models, and clears it when models return.
 */
export async function settleEndpointTestReset(
  params: SettleEndpointTestResetParams,
): Promise<boolean> {
  const { endpointId, didReset, hasModels } = params

  if (hasModels) {
    await clearEndpointInstanceReset(endpointId)

    return false
  }

  return didReset || getEndpointSync(endpointId)?.instanceReset === true
}
