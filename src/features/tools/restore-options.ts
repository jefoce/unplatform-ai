'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { ModelInstallView } from '@/core/models/model-types'
import { RESTORE_KINDS, RESTORE_MODEL_BY_KIND, type RestoreKind } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'

import { pickToolSource, sortToolSources, type ToolSource } from './tool-sources'
import { useBuiltinModels } from './use-builtin-models'

interface RestoreOptionSourcesParams {
  sources: readonly ToolSource[]
  models: readonly ModelInstallView[]
  media: 'image' | 'video'
  hasColor: boolean
}

interface BuiltinRestoreSourceParams {
  kind: RestoreKind
  sources: readonly ToolSource[]
  models: readonly ModelInstallView[]
  media: 'image' | 'video'
  hasColor: boolean
}

interface RestoreModelLookupParams {
  models: readonly ModelInstallView[]
  base: ToolSource | undefined
  kind: RestoreKind
}

interface RestoreModelLookup {
  model: ModelInstallView | undefined
  modelId: string
}

interface SourceInstalledParams {
  model: ModelInstallView | undefined
  base: ToolSource | undefined
}

interface SourceOutdatedParams {
  model: ModelInstallView | undefined
  base: ToolSource | undefined
}

interface SourceSizeParams {
  model: ModelInstallView | undefined
  base: ToolSource | undefined
}

interface SourceReasonParams {
  kind: RestoreKind
  hasColor: boolean
  base: ToolSource | undefined
}

function findRestoreBase(
  sources: readonly ToolSource[],
  kind: RestoreKind,
): ToolSource | undefined {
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

  return base?.outdated === true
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
  base: ToolSource | undefined,
): number | null {
  if (!isNil(base)) {
    return base.minFreeMemoryMb
  }

  if (!isNil(model)) {
    return model.floor
  }

  return null
}

function fallbackRestoreSource(kind: RestoreKind, media: 'image' | 'video'): ToolSource {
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
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function builtinRestoreSource(params: BuiltinRestoreSourceParams): ToolSource {
  const { kind, sources, models, media, hasColor } = params
  const base = findRestoreBase(sources, kind)
  const lookup = lookupRestoreModel({ models, base, kind })

  const source: ToolSource = {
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
  optionSources: ToolSource[]
  onBuiltin: () => void
  onCustom: (source: ToolSource) => void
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

export function restoreOptionSources(params: RestoreOptionSourcesParams): ToolSource[] {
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
  sources: readonly ToolSource[]
  media: 'image' | 'video'
  hasColor: boolean
  isEnabled: boolean
}

/**
 * Restore options for one surface. Built-in modes and ComfyUI engines share one list.
 */
export function useRestoreOptionSources(params: UseRestoreOptionSourcesParams): ToolSource[] {
  const { sources, media, hasColor, isEnabled } = params
  const models = useBuiltinModels({ isEnabled })

  if (!isEnabled) {
    return [...sources]
  }

  return restoreOptionSources({ sources, models, media, hasColor })
}
