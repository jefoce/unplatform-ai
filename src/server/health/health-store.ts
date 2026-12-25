import 'server-only'

import { isNil } from 'lodash-es'

import { ENDPOINT_HEALTH_MAX_AGE_MS } from '@/core/constants'
import { type EndpointHealthState } from '@/core/endpoints'

import { globalState } from '../global-state'

export interface HealthEntry extends EndpointHealthState {
  maxRunning: number | null

  /** When the endpoint last reported its limit. Other successful calls do not renew it. */
  maxRunningAt: string | null
  verified: boolean
  featureWarnings: readonly string[]
}

interface EndpointHealthStore {
  entries: Map<string, HealthEntry>
  failures: Map<string, number>
  isListening: boolean
}

export const store = globalState<EndpointHealthStore>('endpointHealth', () => {
  return { entries: new Map(), failures: new Map(), isListening: false }
})

export function now(): string {
  return new Date().toISOString()
}

export function getHealth(endpointId: string): EndpointHealthState | null {
  const entry = store.entries.get(endpointId)

  if (isNil(entry)) {
    return null
  }

  return { state: entry.state, checkedAt: entry.checkedAt, message: entry.message }
}

export function isHealthFresh(entry: EndpointHealthState): boolean {
  const checkedAt = Date.parse(entry.checkedAt)

  if (!Number.isFinite(checkedAt)) {
    return false
  }

  return Date.now() - checkedAt <= ENDPOINT_HEALTH_MAX_AGE_MS
}
