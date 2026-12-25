import 'server-only'

import { isNil } from 'lodash-es'

import { CATALOG_CHECKING_REASON, CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { ENDPOINT_FAILURE_THRESHOLD, ENDPOINT_JOB_FAILURE_THRESHOLD } from '@/core/constants'
import { type EndpointHealthStatus, isOfflineHealthStatus } from '@/core/endpoints'
import { endpointText } from '@/core/mlx/mlx-text'
import { CUSTOM_FORBIDDEN_MESSAGE, CUSTOM_TOKEN_MESSAGE } from '@/core/providers/custom-messages'

import { healthStateOf, networkError } from '../providers/custom/errors'
import {
  type CustomHealthOutcome,
  registerCustomHealthListener,
} from '../providers/custom/health-events'
import { ProviderError } from '../providers/provider-error'
import { nextCapacity } from './endpoint-capacity'
import {
  errorMessageOf,
  isTimeoutFailure,
  kindOfError,
  kindOfStatus,
  logOffline,
  logOnline,
  shortHealthText,
} from './endpoint-health-report'
import { now, store } from './health-store'

export interface RecordHealthOkParams {
  maxRunning?: number | null
  featureWarnings?: readonly string[]
}

type HealthFailureSource = 'job' | 'catalog'

export interface SetEndpointHealthParams {
  endpointId: string
  status: EndpointHealthStatus
  message: string | null
  maxRunning?: number | null
  verified?: boolean
}

export interface RecordHealthFromErrorParams {
  endpointId: string
  error: unknown
  source: HealthFailureSource
  isJobRunning: boolean
}

export interface RecordHealthFailureParams {
  endpointId: string
  status: EndpointHealthStatus
  message: string
  isJobRunning?: boolean
}

interface HealthFailureParams {
  endpointId: string
  status: EndpointHealthStatus
  message: string
  kind: string
  isJobRunning: boolean
}

interface WriteFailureEntryParams {
  endpointId: string
  status: EndpointHealthStatus
  message: string
  kind: string
  isVerified: boolean
  previousState: EndpointHealthStatus | undefined
}

function recordHealthOutcome(endpointId: string, outcome: CustomHealthOutcome): void {
  if (outcome.state === 'ok') {
    recordHealthOk(endpointId, {
      maxRunning: outcome.maxRunning,
      featureWarnings: outcome.featureWarnings,
    })

    return
  }

  recordHealthFailure({
    endpointId,
    status: outcome.state,
    message: outcome.message ?? '',
  })
}

export function registerEndpointHealthListener(): void {
  if (store.isListening) {
    return
  }

  store.isListening = true
  registerCustomHealthListener(recordHealthOutcome)
}

/**
 * A successful poll resets the failure count and keeps the last known limit.
 */
export function recordHealthOk(endpointId: string, params: RecordHealthOkParams = {}): void {
  const { maxRunning, featureWarnings } = params
  const previous = store.entries.get(endpointId)

  store.failures.delete(endpointId)

  store.entries.set(endpointId, {
    state: 'ok',
    checkedAt: now(),
    message: null,
    ...nextCapacity(previous, maxRunning),
    verified: true,
    featureWarnings: featureWarnings ?? previous?.featureWarnings ?? [],
  })

  if (!isNil(previous) && isOfflineHealthStatus(previous.state)) {
    logOnline(endpointId)
  }
}

/** A timeout only closes an endpoint while a job poll keeps failing. */
function isQualifyingFailure(error: unknown, source: HealthFailureSource): boolean {
  if (isTimeoutFailure(error)) {
    return source === 'job'
  }

  if (error instanceof TypeError) {
    return true
  }

  if (!(error instanceof ProviderError)) {
    return false
  }

  return (
    error.code === 'comfy_unavailable' ||
    error.code === 'protocol' ||
    error.status === 401 ||
    error.status === 403
  )
}

function healthStateOfError(error: unknown): EndpointHealthStatus {
  if (error instanceof ProviderError) {
    return healthStateOf(error)
  }

  return healthStateOf(networkError(error))
}

function isOffline(endpointId: string): boolean {
  return isOfflineHealthStatus(store.entries.get(endpointId)?.state)
}

function writeFailureEntry(params: WriteFailureEntryParams): void {
  const { endpointId, status, message, kind, isVerified, previousState } = params
  const entryMessage = message === '' ? null : message
  const previous = store.entries.get(endpointId)

  store.entries.set(endpointId, {
    state: status,
    checkedAt: now(),
    message: entryMessage,
    ...nextCapacity(previous, null),
    verified: isVerified,
    featureWarnings: previous?.featureWarnings ?? [],
  })

  if (isNil(previousState) || previousState === 'ok') {
    logOffline({ endpointId, kind, message: shortHealthText(message) })
  }
}

/** Counts failures, and closes an unverified endpoint on the first one. */
function applyFailure(params: HealthFailureParams): boolean {
  const { endpointId, status, message, kind, isJobRunning } = params
  const previous = store.entries.get(endpointId)

  if (isNil(previous) || !previous.verified) {
    writeFailureEntry({
      endpointId,
      status,
      message,
      kind,
      isVerified: false,
      previousState: previous?.state,
    })

    return isOfflineHealthStatus(status)
  }

  const failures = (store.failures.get(endpointId) ?? 0) + 1

  store.failures.set(endpointId, failures)

  const threshold = isJobRunning ? ENDPOINT_JOB_FAILURE_THRESHOLD : ENDPOINT_FAILURE_THRESHOLD

  if (failures < threshold) {
    return isOfflineHealthStatus(previous.state)
  }

  writeFailureEntry({
    endpointId,
    status,
    message,
    kind,
    isVerified: true,
    previousState: previous.state,
  })

  return isOfflineHealthStatus(status)
}

/** Feeds a failed job poll, catalog fetch or probe into the failure counter. */
export function recordHealthFromError(params: RecordHealthFromErrorParams): boolean {
  const { endpointId, error, source, isJobRunning } = params

  if (!isQualifyingFailure(error, source)) {
    return isOffline(endpointId)
  }

  return applyFailure({
    endpointId,
    status: healthStateOfError(error),
    message: errorMessageOf(error),
    kind: kindOfError(error),
    isJobRunning,
  })
}

/** Same rule for a failure that arrives as a ready status, like the endpoint test. */
export function recordHealthFailure(params: RecordHealthFailureParams): boolean {
  const { endpointId, status, message, isJobRunning = false } = params

  return applyFailure({
    endpointId,
    status,
    message,
    kind: kindOfStatus(status),
    isJobRunning,
  })
}

/** Manual health entry from Settings or an explicit state write. */
export function setEndpointHealth(params: SetEndpointHealthParams): void {
  const { endpointId, status, message, maxRunning, verified: isVerified = true } = params
  const previous = store.entries.get(endpointId)

  store.entries.set(endpointId, {
    state: status,
    checkedAt: now(),
    message,
    ...nextCapacity(previous, maxRunning),
    verified: isVerified,
    featureWarnings: previous?.featureWarnings ?? [],
  })
}

/**
 * Last feature warnings reported by the endpoint health probe.
 */
export function getEndpointFeatureWarnings(endpointId: string): readonly string[] {
  return store.entries.get(endpointId)?.featureWarnings ?? []
}

export function forgetEndpointHealth(endpointId: string): void {
  store.entries.delete(endpointId)
  store.failures.delete(endpointId)
}

/** True only after a health check succeeded in this session. */
export function isEndpointVerified(endpointId: string): boolean {
  return store.entries.get(endpointId)?.verified ?? false
}

export type EndpointPhase = 'checking' | EndpointHealthStatus

/** No recorded result reads as checking, never as a failure. */
export function endpointPhase(endpointId: string): EndpointPhase {
  return store.entries.get(endpointId)?.state ?? 'checking'
}

/** An endpoint may start work only on a current ok result. */
export function isEndpointUsable(endpointId: string): boolean {
  return endpointPhase(endpointId) === 'ok'
}

/** Text for the Generate gate and the catalog row, null when the endpoint is ok. */
export function endpointBlockReason(endpointId: string): string | null {
  const phase = endpointPhase(endpointId)

  if (phase === 'ok') {
    return null
  }

  if (phase === 'checking') {
    return endpointText(endpointId, CATALOG_CHECKING_REASON)
  }

  if (phase === 'unauthorized') {
    return endpointText(endpointId, CUSTOM_TOKEN_MESSAGE)
  }

  if (phase === 'forbidden') {
    return endpointText(endpointId, CUSTOM_FORBIDDEN_MESSAGE)
  }

  return endpointText(endpointId, CATALOG_UNREACHABLE_REASON)
}

export function __resetEndpointHealthForTests(): void {
  store.entries.clear()
  store.failures.clear()
  store.isListening = false
}
