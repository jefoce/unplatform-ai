'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { ModelInstallView } from '@/core/models/model-types'
import { RESTORE_KINDS, RESTORE_MODEL_BY_KIND, type RestoreKind } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { pickToolSource, sortToolSources } from './tool-sources'
import { useBuiltinModels } from './use-builtin-models'

interface RestoreOptionSourcesParams {
  sources: readonly ToolAvailabilityEntry[]
  models: readonly ModelInstallView[]
  media: 'image' | 'video'
  hasColor: boolean
}

interface BuiltinRestoreSourceParams {
  kind: RestoreKind
  sources: readonly ToolAvailabilityEntry[]
  models: readonly ModelInstallView[]
  media: 'image' | 'video'
  hasColor: boolean
}

interface RestoreModelLookupParams {
  models: readonly ModelInstallView[]
  base: ToolAvailabilityEntry | undefined
  kind: RestoreKind
}

interface RestoreModelLookup {
  model: ModelInstallView | undefined
  modelId: string
}

interface SourceInstalledParams {
  model: ModelInstallView | undefined
  base: ToolAvailabilityEntry | undefined
}

interface SourceOutdatedParams {
  model: ModelInstallView | undefined
  base: ToolAvailabilityEntry | undefined
}

interface SourceSizeParams {
  model: ModelInstallView | undefined
  base: ToolAvailabilityEntry | undefined
}

interface SourceReasonParams {
  kind: RestoreKind
  hasColor: boolean
  base: ToolAvailabilityEntry | undefined
}

function findRestoreBase(
  sources: readonly ToolAvailabilityEntry[],
  kind: RestoreKind,
): ToolAvailabilityEntry | undefined {
  return sources.find((source) => {
    return source.engine === 'builtin' && source.tier === kind
  })
}

function lookupRestoreModel(params: RestoreModelLookupParams): RestoreModelLookup {
  const { models, base, kind } = params
  const fallbackId = RESTORE_MODEL_BY_KIND[kind]
  const modelId = base?.modelId ?? fallbackId

  const exact = models.find((candidate) => {
    return candidate.id === modelId
  })

  if (!isNil(exact)) {
    return { model: exact, modelId }
  }

  const fallback = models.find((candidate) => {
    return candidate.id === fallbackId
  })

  return { model: fallback, modelId }
}

function sourceInstalled(params: SourceInstalledParams): boolean {
  const { model, base } = params

  if (!isNil(model)) {
    return model.state === 'installed'
  }

  return base?.installed ?? false
}

function sourceOutdated(params: SourceOutdatedParams): boolean {
  const { model, base } = params

  if (!isNil(model)) {
    return model.state === 'outdated'
  }

  return base?.outdated ?? false
}

function sourceSize(params: SourceSizeParams): number | null {
  const { model, base } = params

  if (isNil(model)) {
    return base?.sizeBytes ?? null
  }

  if (model.state === 'installed') {
    return model.bytesOnDisk
  }

  return model.totalBytes
}

function sourceReason(params: SourceReasonParams): string | null {
  const { kind, hasColor, base } = params

  if (kind === 'colorize' && hasColor) {
    return RESTORE_COLOR_EXISTS_MESSAGE
  }

  return base?.reason ?? null
}

function sourceMinFree(
  model: ModelInstallView | undefined,
  base: ToolAvailabilityEntry | undefined,
): number | null {
  if (!isNil(base)) {
    return base.minFreeMemoryMb
  }

  if (!isNil(model)) {
    return model.floor
  }

  return null
}

function fallbackRestoreSource(kind: RestoreKind, media: 'image' | 'video'): ToolAvailabilityEntry {
  return {
    role: 'restore',
    engine: 'builtin',
    endpointId: null,
    modelId: RESTORE_MODEL_BY_KIND[kind],
    title: kind,
    kind: media,
    maskMax: 0,
    priceUsd: null,
    tier: kind,
    installed: false,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function builtinRestoreSource(params: BuiltinRestoreSourceParams): ToolAvailabilityEntry {
  const { kind, sources, models, media, hasColor } = params
  const base = findRestoreBase(sources, kind)
  const lookup = lookupRestoreModel({ models, base, kind })

  const source: ToolAvailabilityEntry = {
    ...fallbackRestoreSource(kind, media),
    ...base,
    engine: 'builtin',
    endpointId: null,
    modelId: lookup.modelId,
    title: base?.title ?? lookup.model?.title ?? kind,
    tier: kind,
    installed: sourceInstalled({ model: lookup.model, base }),
    outdated: sourceOutdated({ model: lookup.model, base }),
    minFreeMemoryMb: sourceMinFree(lookup.model, base),
    sizeBytes: sourceSize({ model: lookup.model, base }),
    reason: sourceReason({ kind, hasColor, base }),
  }

  return source
}

interface SelectRestoreModelParams {
  key: string
  optionSources: ToolAvailabilityEntry[]
  onBuiltin: () => void
  onCustom: (source: ToolAvailabilityEntry) => void
  onKind: (kind: RestoreKind) => void
}

export function selectRestoreModel(params: SelectRestoreModelParams): void {
  const { key, optionSources, onBuiltin, onCustom, onKind } = params
  const picked = pickToolSource({ sources: optionSources, sourceKey: key })

  if (isNil(picked)) {
    return
  }

  if (picked.engine === 'custom') {
    onCustom(picked)
    onKind('faces')

    return
  }

  onBuiltin()

  if (isOneOf(RESTORE_KINDS, picked.tier)) {
    onKind(picked.tier)
  }
}

export function restoreOptionSources(params: RestoreOptionSourcesParams): ToolAvailabilityEntry[] {
  const { sources, models, media, hasColor } = params

  const builtins = RESTORE_KINDS.map((kind) => {
    return builtinRestoreSource({ kind, sources, models, media, hasColor })
  })

  const custom = sources.filter((source) => {
    return source.engine === 'custom'
  })

  return sortToolSources([...builtins, ...custom])
}

interface UseRestoreOptionSourcesParams {
  sources: readonly ToolAvailabilityEntry[]
  media: 'image' | 'video'
  hasColor: boolean
  isEnabled: boolean
}

/**
 * Restore options for one surface. Built-in modes and ComfyUI engines share one list.
 */
export function useRestoreOptionSources(
  params: UseRestoreOptionSourcesParams,
): ToolAvailabilityEntry[] {
  const { sources, media, hasColor, isEnabled } = params
  const models = useBuiltinModels({ isEnabled })

  if (!isEnabled) {
    return [...sources]
  }

  return restoreOptionSources({ sources, models, media, hasColor })
}
