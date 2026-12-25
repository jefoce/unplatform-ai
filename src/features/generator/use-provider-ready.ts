'use client'

import { isNil } from 'lodash-es'

import type { EndpointOverviewEntry } from '@/core/api/endpoints'
import {
  type CatalogEntry,
  catalogEntryBlocker,
  missingModelReason,
  type ModelCatalog,
} from '@/core/catalog'
import { isNonEmptyString } from '@/core/guards'
import type { HistoryFacetKind } from '@/core/history-facets'
import { isCustomPresetId } from '@/core/presets/custom'
import { OPENROUTER_UNREACHABLE_REASON } from '@/core/providers/openrouter'
import type { CreditsInfo, SecretStatus } from '@/core/types'
import { useSecrets } from '@/features/settings/use-secrets'
import { useEndpointsSnapshot } from '@/features/shared/EndpointsStatusProvider'
import { useCatalog } from '@/lib/api/catalog'
import { useCredits } from '@/lib/api/credits'
import { endpointById, hasReadyEndpoint } from '@/lib/api/endpoints-status'

const PROVIDER_KEY_REASON = 'Add your OpenRouter key in Settings.'

export interface ProviderReady {
  isEndpointChecking: boolean
  isKeyMissing: boolean
  isReady: boolean
  reason: string | null
}

interface CatalogEntryParams {
  catalog: ModelCatalog | null | undefined
  presetId: string | undefined
}

function entryOf(params: CatalogEntryParams): CatalogEntry | null {
  const { catalog, presetId } = params

  if (isNil(catalog) || isNil(presetId)) {
    return null
  }

  return (
    catalog.entries.find((item) => {
      return item.presetId === presetId
    }) ?? null
  )
}

/**
 * Model-specific blocking reason first, then the key. A stale export stays
 * runnable, its warning lives in the picker row.
 */
function modelReason(entry: CatalogEntry | null): string | null {
  if (isNil(entry)) {
    return null
  }

  return catalogEntryBlocker(entry)
}

interface KeyMissingParams {
  status: SecretStatus | undefined
  credits: CreditsInfo | undefined
}

function isKeyMissingNow(params: KeyMissingParams): boolean {
  const { status, credits } = params

  if (isNil(status)) {
    return false
  }

  return !status.keys.OPENROUTER_API_KEY.set && credits?.source !== 'mock'
}

function isOpenRouterOffline(isCustomId: boolean, credits: CreditsInfo | undefined): boolean {
  if (isCustomId) {
    return false
  }

  return credits?.isReachable === false
}

interface OpenRouterReasonParams {
  isKeyMissing: boolean
  isUnreachable: boolean
}

function openRouterReason(params: OpenRouterReasonParams): string | null {
  const { isKeyMissing, isUnreachable } = params

  if (isKeyMissing) {
    return PROVIDER_KEY_REASON
  }

  if (isUnreachable) {
    return OPENROUTER_UNREACHABLE_REASON
  }

  return null
}

interface ReasonParams {
  entry: CatalogEntry | null
  isKeyMissing: boolean
  isCustomId: boolean
  presetId: string
  isCatalogLoading: boolean
  isOpenRouterUnreachable: boolean
}

function readyReason(params: ReasonParams): string | null {
  const { entry, isKeyMissing, isCustomId, isCatalogLoading, isOpenRouterUnreachable } = params
  const model = modelReason(entry)

  if (!isNil(model)) {
    return model
  }

  if (isCustomId && isNil(entry) && !isCatalogLoading) {
    return missingModelReason(params.presetId)
  }

  const isOpenRouter = !isCustomId && (isNil(entry) || entry.source.kind === 'openrouter')

  if (!isOpenRouter) {
    return null
  }

  return openRouterReason({ isKeyMissing, isUnreachable: isOpenRouterUnreachable })
}

/**
 * Keychain read failures replace the generic ready reason.
 */
function providerReason(
  readyMessage: string | null,
  status: SecretStatus | undefined,
): string | null {
  const loadError = status?.loadError

  if (isNonEmptyString(loadError)) {
    return loadError
  }

  return readyMessage
}

/**
 * True while the selected custom endpoint is still in its boot probe.
 */
function isSelectedEndpointChecking(
  entry: CatalogEntry | null,
  endpoints: readonly EndpointOverviewEntry[],
): boolean {
  if (isNil(entry)) {
    return false
  }

  return endpointById(endpoints, entry.source.instanceId)?.status === 'checking'
}

export interface PresetReadyParams {
  presetId: string
  status: SecretStatus | undefined
  credits: CreditsInfo | undefined
  endpoints: readonly EndpointOverviewEntry[]
  catalog: ModelCatalog | null | undefined
  isLoading: boolean
  kind: HistoryFacetKind
}

/**
 * Ready gate for one preset: provider key, catalog entry and endpoint health.
 */
export function presetReady(params: PresetReadyParams): ProviderReady {
  const { presetId, status, credits, endpoints, catalog, isLoading, kind } = params
  const entry = entryOf({ catalog, presetId })
  const isKeyMissing = isKeyMissingNow({ status, credits })
  const isCustomReady = hasReadyEndpoint(endpoints, kind)
  const isReady = !isKeyMissing || isCustomReady
  const isCustomId = !isNil(presetId) && isCustomPresetId(presetId)
  const isEndpointChecking = isSelectedEndpointChecking(entry, endpoints)
  const isOpenRouterUnreachable = isOpenRouterOffline(isCustomId, credits)

  const readyMessage = readyReason({
    entry,
    isKeyMissing,
    isCustomId,
    presetId: presetId ?? '',
    isCatalogLoading: isLoading,
    isOpenRouterUnreachable,
  })

  const reason = providerReason(readyMessage, status)

  return { isEndpointChecking, isKeyMissing, isReady: isReady && isNil(reason), reason }
}

/**
 * Ready gate: an OpenRouter key or one healthy custom endpoint for the tab kind.
 */
export function useProviderReady(
  presetId?: string,
  kind: HistoryFacetKind = 'video',
): ProviderReady {
  const { status } = useSecrets()
  const { credits } = useCredits()
  const { endpoints } = useEndpointsSnapshot()
  const { catalog, isLoading } = useCatalog()

  if (isNil(presetId)) {
    return { isEndpointChecking: false, isKeyMissing: false, isReady: true, reason: null }
  }

  return presetReady({ presetId, status, credits, endpoints, catalog, isLoading, kind })
}
