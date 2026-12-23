import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { ENDPOINT_CAPACITY_MAX_AGE_MS } from '@/core/constants'
import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { MLX_QUEUE_MAX } from '@/core/mlx/run-limits'

import { endpointQueueKey, getEndpointsSync } from '../providers/custom/endpoint-source'
import { type HealthEntry, now, store } from './health-store'

type RunningCapacity = Pick<HealthEntry, 'maxRunning' | 'maxRunningAt'>

/** A reported limit starts a new observation. Without one the last observation stays as it was. */
export function nextCapacity(
  previous: HealthEntry | undefined,
  reported: number | null | undefined,
): RunningCapacity {
  if (!isNil(reported)) {
    return { maxRunning: reported, maxRunningAt: now() }
  }

  return {
    maxRunning: previous?.maxRunning ?? null,
    maxRunningAt: previous?.maxRunningAt ?? null,
  }
}

function isCapacityFresh(entry: HealthEntry): boolean {
  if (isNil(entry.maxRunningAt)) {
    return false
  }

  return Date.now() - Date.parse(entry.maxRunningAt) <= ENDPOINT_CAPACITY_MAX_AGE_MS
}

/** True when the endpoint reported a limit once and it is too old to trust. */
export function isCapacityExpired(endpointId: string): boolean {
  const entry = store.entries.get(endpointId)

  if (isNil(entry) || isNil(entry.maxRunning)) {
    return false
  }

  return !isCapacityFresh(entry)
}

/**
 * Smallest fresh cap across endpoints that report the same pack instance.
 * An expired cap is ignored, and with none left the limit is one.
 */
export function getMaxRunning(instanceKey: string): number {
  // One queue for images and videos keeps their order, and every card knows its real place.
  if (instanceKey === MLX_ENDPOINT_ID) {
    return MLX_QUEUE_MAX
  }

  const endpoints = getEndpointsSync().filter((endpoint) => {
    return endpointQueueKey(endpoint) === instanceKey
  })

  const values: number[] = []

  for (const endpoint of endpoints) {
    const entry = store.entries.get(endpoint.id)

    if (!isNil(entry) && !isNil(entry.maxRunning) && isCapacityFresh(entry)) {
      values.push(entry.maxRunning)
    }
  }

  if (isEmpty(values)) {
    return 1
  }

  return Math.min(...values)
}
