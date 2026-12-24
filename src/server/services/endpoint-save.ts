import 'server-only'

import { randomUUID } from 'node:crypto'

import { isNil, isUndefined, keyBy } from 'lodash-es'

import type { EndpointInput, EndpointOverview, SaveEndpointsParams } from '@/core/api/endpoints'
import {
  type CustomEndpoint,
  type CustomEndpointLastHealth,
  ENDPOINT_BADGE_PATTERN,
} from '@/core/schemas/custom-endpoint'

import { clearModelCatalog } from '../catalog/model-catalog'
import { HttpError } from '../errors'
import { isUuid } from '../fs/media-ref'
import { forgetEndpointHealth, setEndpointHealth } from '../health/endpoint-health'
import { probeEnabledEndpoints } from '../health/endpoint-probe'
import { resetCustomProviders } from '../providers/registry'
import {
  applyEndpoints,
  type ApplyEndpointsResult,
  type EndpointEntry,
  listEndpoints,
  normalizeBaseUrl,
} from '../repos/endpoints'
import { secretsReadyForWrite } from '../secrets'
import { withLock } from '../sync/lock'
import { pruneEndpointCaches } from './endpoint-cache-prune'
import { getEndpointOverview } from './endpoint-overview'
import { clearEndpointTests, lastTestAt, lastTestFor } from './endpoint-test-cache'
import { isBlockedEndpointUrl } from './endpoint-test-http'
import {
  planEndpointTokens,
  readTokenMap,
  restoreEndpointTokens,
  writeEndpointTokens,
} from './endpoint-tokens'

interface PreparedEndpoint {
  entry: EndpointEntry
  token: string | null | undefined
}

interface SettleSavedHealthParams {
  previous: CustomEndpoint | undefined
  item: PreparedEndpoint
  tokenMap: Record<string, string>
}

interface ResolveLastHealthParams {
  previous: CustomEndpoint | undefined
  baseUrl: string
  token: string | null
  storedToken: string | null
}

interface ResolvedLastHealth {
  lastHealth: CustomEndpointLastHealth | null
  keepHealth: boolean
  isSessionTest: boolean
}

interface SavedHealth {
  id: string
  resolved: ResolvedLastHealth
}

export async function saveEndpoints(params: SaveEndpointsParams): Promise<EndpointOverview> {
  const prepared = params.endpoints.map((input) => {
    return { entry: toEntry(input), token: input.token }
  })

  assertBadges(prepared)

  return withLock('endpoint-save', () => {
    return saveLocked(prepared)
  })
}

/**
 * Serialized under one save lock so the token map and the endpoint file come from one save.
 */
async function saveLocked(prepared: PreparedEndpoint[]): Promise<EndpointOverview> {
  await secretsReadyForWrite()
  const current = await listEndpoints()
  const previousById = keyBy(current, 'id')
  const tokenMap = readTokenMap()

  const saved = prepared.map((item) => {
    return { ...item, token: tokenAfterSave({ previous: previousById[item.entry.id], item }) }
  })

  const changes = saved.map((item) => {
    return { id: item.entry.id, token: item.token }
  })

  const preparedIds = new Set(
    saved.map((item) => {
      return item.entry.id
    }),
  )

  const removedIds = current.flatMap((endpoint) => {
    if (preparedIds.has(endpoint.id)) {
      return []
    }

    return [endpoint.id]
  })

  const plan = await planEndpointTokens({ changes, removedIds })

  await writeEndpointTokens(plan.serialized)

  const savedHealths = saved.map((item) => {
    const previous = previousById[item.entry.id]
    const resolved = resolveSavedHealth({ previous, item, tokenMap })

    item.entry.lastHealth = resolved.lastHealth

    return { id: item.entry.id, resolved }
  })

  let result: ApplyEndpointsResult

  try {
    result = await applyEndpoints({
      entries: saved.map((item) => {
        return item.entry
      }),
    })
  } catch (error) {
    await restoreEndpointTokens(plan.current)

    throw error
  }

  applySavedHealth(savedHealths)

  for (const id of result.removedIds) {
    forgetEndpointHealth(id)
  }

  await pruneEndpointCaches({ current, prepared: saved, removedIds: result.removedIds })
  clearEndpointTests()
  clearModelCatalog()
  resetCustomProviders()

  const overview = await getEndpointOverview()

  // The save is done. A failed probe write must not become an unhandled rejection.
  void probeEnabledEndpoints().catch((error: unknown) => {
    console.error('[unplatform-ai] endpoint probe after save failed', error)
  })

  return overview
}

/** The saved health comes from the last server test, never from the client body. */
function resolveSavedHealth(params: SettleSavedHealthParams): ResolvedLastHealth {
  const { previous, item, tokenMap } = params
  const id = item.entry.id
  const token = effectiveToken({ item, tokenMap })
  const storedToken = tokenMap[id] ?? null

  return resolveLastHealth({
    previous,
    baseUrl: item.entry.baseUrl,
    token,
    storedToken,
  })
}

/** Runs only after the endpoint file is safely written. */
function applySavedHealth(healths: SavedHealth[]): void {
  for (const health of healths) {
    const { resolved } = health

    if (resolved.isSessionTest && !isNil(resolved.lastHealth)) {
      setEndpointHealth({
        endpointId: health.id,
        status: 'ok',
        message: null,
        maxRunning: resolved.lastHealth.maxRunning,
        verified: true,
      })

      continue
    }

    if (!resolved.keepHealth) {
      forgetEndpointHealth(health.id)
    }
  }
}

/** A success wins, then a newer failure, then the unchanged-endpoint fallback. */
function resolveLastHealth(params: ResolveLastHealthParams): ResolvedLastHealth {
  const { previous, baseUrl, token, storedToken } = params
  const tested = lastTestFor({ baseUrl, token })

  if (!isNil(tested)) {
    return { lastHealth: tested, keepHealth: true, isSessionTest: true }
  }

  const testedAt = lastTestAt({ baseUrl, token })

  if (!isNil(testedAt) && beatsStoredHealth(testedAt, previous?.lastHealth?.checkedAt ?? null)) {
    return { lastHealth: null, keepHealth: true, isSessionTest: false }
  }

  if (isNil(previous)) {
    return { lastHealth: null, keepHealth: false, isSessionTest: false }
  }

  if (previous.baseUrl !== baseUrl || token !== storedToken) {
    return { lastHealth: null, keepHealth: false, isSessionTest: false }
  }

  return { lastHealth: previous.lastHealth, keepHealth: true, isSessionTest: false }
}

/** Same-millisecond failure counts, the in-memory entry already shows it. */
function beatsStoredHealth(checkedAt: string, storedAt: string | null): boolean {
  if (isNil(storedAt)) {
    return true
  }

  return Date.parse(checkedAt) >= Date.parse(storedAt)
}

interface EffectiveTokenParams {
  item: PreparedEndpoint
  tokenMap: Record<string, string>
}

function effectiveToken(params: EffectiveTokenParams): string | null {
  const { item, tokenMap } = params

  if (!isUndefined(item.token)) {
    const token = item.token?.trim() ?? ''

    if (token === '') {
      return null
    }

    return token
  }

  return tokenMap[item.entry.id] ?? null
}

interface TokenAfterSaveParams {
  previous: CustomEndpoint | undefined
  item: PreparedEndpoint
}

/**
 * A blank token field never carries a stored token to a different host.
 */
function tokenAfterSave(params: TokenAfterSaveParams): string | null | undefined {
  const { previous, item } = params

  if (isUndefined(item.token) && !isNil(previous) && previous.baseUrl !== item.entry.baseUrl) {
    return null
  }

  return item.token
}

function toEntry(input: EndpointInput): EndpointEntry {
  let id: string = randomUUID()

  if (!isNil(input.id) && isUuid(input.id)) {
    id = input.id
  }

  const baseUrl = normalizeBaseUrl(input.baseUrl)

  if (isBlockedEndpointUrl(baseUrl)) {
    throw new HttpError(400, 'Endpoint URL is not allowed')
  }

  return {
    id,
    label: input.label,
    badge: input.badge ?? undefined,
    baseUrl,
    enabled: input.enabled,
    pricing: input.pricing,
    instanceId: input.instanceId,
    isInstanceReset: input.isInstanceReset,
    lastHealth: input.lastHealth,
  }
}

function assertBadges(prepared: PreparedEndpoint[]): void {
  const used = new Set<string>()

  for (const item of prepared) {
    const badge = (item.entry.badge ?? '').trim().toUpperCase()

    if (badge === '') {
      continue
    }

    if (!ENDPOINT_BADGE_PATTERN.test(badge)) {
      throw new HttpError(400, 'Badge must be 1 to 4 uppercase letters or digits')
    }

    if (used.has(badge)) {
      throw new HttpError(400, `Badge ${badge} is already used`)
    }

    used.add(badge)
  }
}
