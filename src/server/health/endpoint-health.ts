/* eslint-disable max-lines -- one health store owns probe, status and failure writes */
import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isEmpty, isNil } from 'lodash-es'

import { CATALOG_CHECKING_REASON, CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import {
  CUSTOM_CHECK_TIMEOUT_MS,
  ENDPOINT_CAPACITY_MAX_AGE_MS,
  ENDPOINT_FAILURE_THRESHOLD,
  ENDPOINT_HEALTH_MAX_AGE_MS,
  ENDPOINT_JOB_FAILURE_THRESHOLD,
} from '@/core/constants'
import {
  type EndpointHealthState,
  type EndpointHealthStatus,
  isOfflineHealthStatus,
} from '@/core/endpoints'
import { CUSTOM_FORBIDDEN_MESSAGE, CUSTOM_TOKEN_MESSAGE } from '@/core/providers/custom-messages'
import type { TestResult } from '@/core/types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { globalState } from '../global-state'
import {
  endpointQueueKey,
  getEndpoint,
  getEndpointsSync,
} from '../providers/custom/endpoint-source'
import { healthStateOf, networkError } from '../providers/custom/errors'
import { runHealthProbe } from '../providers/custom/health'
import {
  type CustomHealthOutcome,
  registerCustomHealthListener,
} from '../providers/custom/health-events'
import { customMockCatalogForInstance } from '../providers/mock/custom-mock'
import { ProviderError } from '../providers/provider-error'
import {
  errorMessageOf,
  isTimeoutFailure,
  kindOfError,
  kindOfStatus,
  logOffline,
  logOnline,
  shortHealthText,
} from './endpoint-health-report'
import { noteEndpointInstance } from './endpoint-instance'

interface HealthEntry extends EndpointHealthState {
  maxRunning: number | null

  /** When the endpoint last reported its limit. Other successful calls do not renew it. */
  maxRunningAt: string | null
  verified: boolean
  featureWarnings: readonly string[]
}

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

interface EndpointHealthStore {
  entries: Map<string, HealthEntry>
  failures: Map<string, number>
  isListening: boolean
}

const store = globalState<EndpointHealthStore>('endpointHealth', () => {
  return { entries: new Map(), failures: new Map(), isListening: false }
})

function now(): string {
  return new Date().toISOString()
}

type RunningCapacity = Pick<HealthEntry, 'maxRunning' | 'maxRunningAt'>

/** A reported limit starts a new observation. Without one the last observation stays as it was. */
function nextCapacity(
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
    return CATALOG_CHECKING_REASON
  }

  if (phase === 'unauthorized') {
    return CUSTOM_TOKEN_MESSAGE
  }

  if (phase === 'forbidden') {
    return CUSTOM_FORBIDDEN_MESSAGE
  }

  return CATALOG_UNREACHABLE_REASON
}

function isCapacityFresh(entry: HealthEntry): boolean {
  if (isNil(entry.maxRunningAt)) {
    return false
  }

  return Date.now() - Date.parse(entry.maxRunningAt) <= ENDPOINT_CAPACITY_MAX_AGE_MS
}

/** True when the endpoint reported a limit once and it is too old to trust. */
function isCapacityExpired(endpointId: string): boolean {
  const entry = store.entries.get(endpointId)

  if (isNil(entry) || isNil(entry.maxRunning)) {
    return false
  }

  return !isCapacityFresh(entry)
}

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

/**
 * Smallest fresh cap across endpoints that report the same pack instance.
 * An expired cap is ignored, and with none left the limit is one.
 */
export function getMaxRunning(instanceKey: string): number {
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

export function __resetEndpointHealthForTests(): void {
  store.entries.clear()
  store.failures.clear()
  store.isListening = false
}
