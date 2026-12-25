'use client'

import { useMemo } from 'react'
import { isNil, keyBy } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import { VIDEO_PRESETS } from '@/core/presets'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useCatalog } from '@/lib/api/catalog'

import {
  type PickerGroup,
  pickerGroups,
  type PickerKind,
  type PickerRow,
  toolRow,
} from './picker-groups'
import { currentRow, fallbackRow } from './picker-view'
import { type PickerDraft, useVideoPickerDraft } from './use-model-picker'
import { useRememberedModel } from './use-remembered-model'
import { useToolModelReset } from './use-tool-model-reset'
import { videoPickerModel } from './video-picker-model'

const VIDEO_MODELS = VIDEO_PRESETS.filter((preset) => {
  return preset.deprecated !== true
}).map((preset) => {
  return videoPickerModel(preset, null)
})

const NO_ENTRIES: CatalogEntry[] = []

interface CurrentPickerRowParams {
  groups: readonly PickerGroup[]
  activeTool: ToolKind | undefined
  kind: PickerKind
  selectedId: string
  entry: CatalogEntry | null
  draft: PickerDraft
}

/** The active tool, else the selected model, else what the draft remembers of it. */
function currentPickerRow(params: CurrentPickerRowParams): PickerRow {
  const { groups, activeTool, kind, selectedId, entry, draft } = params

  if (!isNil(activeTool)) {
    return toolRow(activeTool, kind)
  }

  const { savedTitle, savedBadge, savedIcon } = draft

  return (
    currentRow(groups, selectedId) ??
    fallbackRow({ selectedId, entry, savedTitle, savedBadge, savedIcon })
  )
}

/** Images have no aspect dependent badges. */
function pickerAspect(kind: PickerKind, aspect: string | null): string | undefined {
  if (kind === 'image' || isNil(aspect)) {
    return undefined
  }

  return aspect
}

/** Catalog with empty defaults while it loads. A mode can offer only some rows of it. */
function usePickerCatalog(offered: readonly CatalogEntry[] | undefined) {
  const { catalog, isValidating } = useCatalog()

  return {
    catalog,
    isValidating,
    isCatalogLoading: isNil(catalog) || isValidating,
    catalogEntries: offered ?? catalog?.entries ?? NO_ENTRIES,
    toolModelPresetIds: catalog?.toolModelPresetIds ?? [],
  }
}

interface UsePickerSelectionParams {
  models?: readonly PickerModel[]

  /**
   * Replaces the catalog rows, for a mode that offers only some models.
   */
  catalogEntries?: readonly CatalogEntry[]
  selectedId?: string
  onSelectTool?: (tool: ToolKind) => void
  activeTool?: ToolKind
  kind?: PickerKind
  draft?: PickerDraft
}

/**
 * Catalog rows and the current selection of one picker, without its menu state.
 */
export function usePickerSelection(params: UsePickerSelectionParams) {
  const { models = VIDEO_MODELS, kind = 'video', activeTool } = params
  const videoDraft = useVideoPickerDraft()
  const draft = params.draft ?? videoDraft
  const selectedId = params.selectedId ?? draft.presetId

  const { catalog, isValidating, isCatalogLoading, catalogEntries, toolModelPresetIds } =
    usePickerCatalog(params.catalogEntries)

  const hasTools = !isNil(params.onSelectTool)
  const aspect = pickerAspect(kind, draft.aspectRatio)

  const groups = useMemo(() => {
    return pickerGroups({ models, entries: catalogEntries, kind, aspect, hasTools })
  }, [models, catalogEntries, kind, aspect, hasTools])

  const entries = useMemo(() => {
    return new Map(Object.entries(keyBy(catalogEntries, 'presetId')))
  }, [catalogEntries])

  const entry = entries.get(selectedId) ?? null
  const current = currentPickerRow({ groups, activeTool, kind, selectedId, entry, draft })

  useRememberedModel({ selectedId, entry, draft })

  useToolModelReset({
    selectedId,
    kind,
    isCatalogLoaded: !isCatalogLoading,
    toolModelPresetIds,
    setPreset: draft.setPreset,
  })

  return {
    groups,
    entries,
    current,
    draft,
    catalog,
    isValidating,
    isCatalogLoading,
    isTool: !isNil(activeTool) || !isNil(current.toolKind),
  }
}
