'use client'

import { useEffect, useMemo } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import { VIDEO_PRESETS } from '@/core/presets'
import type { PresetIcon } from '@/core/presets/common/icon'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useCatalog } from '@/lib/api/catalog'
import { useBoolean } from '@/lib/use-boolean'
import { useMediaQuery } from '@/lib/use-media-query'
import { Popover } from '@/ui/Popover'
import type { QuotePriceValues } from '@/ui/Price'

import type { RememberModelParams } from '../store/store-state'
import { ModelPickerContent } from './ModelPickerContent'
import { ModelPickerTrigger, type ModelPickerVariant } from './ModelPickerTrigger'
import {
  pickerGroups,
  type PickerKind,
  type PickerRow,
  toolKindOfId,
  toolRow,
} from './picker-groups'
import { currentRow, fallbackRow } from './picker-view'
import { useCatalogRefresh } from './use-catalog-refresh'
import { type PickerDraft, resolvedModel, useVideoPickerDraft } from './use-model-picker'
import { useToolModelReset } from './use-tool-model-reset'
import { videoPickerModel } from './video-picker-model'

const VIDEO_MODELS = VIDEO_PRESETS.filter((preset) => {
  return preset.deprecated !== true
}).map((preset) => {
  return videoPickerModel(preset, null)
})

function pickerAspect(kind: PickerKind, aspect: string | null): string | undefined {
  if (kind === 'image' || isNil(aspect)) {
    return undefined
  }

  return aspect
}

function triggerTitle(row: PickerRow, isCatalogLoading: boolean): string {
  if (!isEmpty(row.title)) {
    if (isNil(row.badge)) {
      return row.title
    }

    return `[${row.badge}] ${row.title}`
  }

  if (isCatalogLoading) {
    return 'Loading model…'
  }

  return 'Model unavailable'
}

interface RememberedModelParams {
  selectedId: string
  entry: CatalogEntry | null
  savedTitle: string | null
  savedBadge: string | null
  savedIcon: PresetIcon
  rememberModel: (params: RememberModelParams) => void
}

function useRememberedModel(params: RememberedModelParams): void {
  const { selectedId, entry, savedTitle, savedBadge, savedIcon, rememberModel } = params
  const resolved = resolvedModel({ entry, selectedId })

  useEffect(() => {
    if (isNil(resolved.title)) {
      return
    }

    const isUnchanged =
      resolved.title === savedTitle && resolved.badge === savedBadge && resolved.icon === savedIcon

    if (isUnchanged) {
      return
    }

    rememberModel({
      id: selectedId,
      title: resolved.title,
      badge: resolved.badge,
      icon: resolved.icon,
    })
  }, [
    selectedId,
    resolved.title,
    resolved.badge,
    resolved.icon,
    savedTitle,
    savedBadge,
    savedIcon,
    rememberModel,
  ])
}

export interface ModelPickerProps {
  models?: readonly PickerModel[]
  selectedId?: string
  onSelect?: (id: string) => void
  onSelectTool?: (tool: ToolKind) => void
  activeTool?: ToolKind
  variant?: ModelPickerVariant
  kind?: PickerKind
  draft?: PickerDraft
  priceHint?: string | null
  toolError?: string | null
  quote?: QuotePriceValues | null
}

/**
 * Preset picker with search, provider groups, prices and a refresh control.
 */
/* eslint-disable-next-line max-lines-per-function, complexity -- one picker owns its draft, menu and catalog state */
export function ModelPicker(props: ModelPickerProps) {
  const modelMenu = useBoolean()
  const refresh = useCatalogRefresh()
  const isWide = useMediaQuery('(min-width: 900px)')
  const videoDraft = useVideoPickerDraft()

  const kind = props.kind ?? 'video'
  const draft = props.draft ?? videoDraft
  const { catalog, isValidating } = useCatalog()

  const selectedId = props.selectedId ?? draft.presetId
  const isBar = props.variant === 'bar'
  const isFetching = refresh.isFetching || isValidating
  const aspect = pickerAspect(kind, draft.aspectRatio)

  const groups = useMemo(() => {
    return pickerGroups({
      models: props.models ?? VIDEO_MODELS,
      entries: catalog?.entries ?? [],
      kind,
      aspect,
      hasTools: !isNil(props.onSelectTool),
    })
  }, [props.models, props.onSelectTool, kind, catalog, aspect])

  const entries = useMemo(() => {
    const map = new Map<string, CatalogEntry>()

    for (const entry of catalog?.entries ?? []) {
      map.set(entry.presetId, entry)
    }

    return map
  }, [catalog])

  const entry = entries.get(selectedId) ?? null
  let activeRow: PickerRow | null = null

  if (!isNil(props.activeTool)) {
    activeRow = toolRow(props.activeTool, kind)
  }

  const current =
    activeRow ??
    currentRow(groups, selectedId) ??
    fallbackRow({
      selectedId,
      entry,
      savedTitle: draft.savedTitle,
      savedBadge: draft.savedBadge,
      savedIcon: draft.savedIcon,
    })

  useRememberedModel({
    selectedId,
    entry,
    savedTitle: draft.savedTitle,
    savedBadge: draft.savedBadge,
    savedIcon: draft.savedIcon,
    rememberModel: draft.rememberModel,
  })

  const isCatalogLoading = isNil(catalog) || isValidating

  useToolModelReset({
    selectedId,
    kind,
    isCatalogLoaded: !isCatalogLoading,
    toolModelPresetIds: catalog?.toolModelPresetIds ?? [],
    setPreset: draft.setPreset,
  })

  const handleOpenChange = (isOpen: boolean): void => {
    modelMenu.set(isOpen)

    if (isOpen) {
      refresh.refresh()
    }
  }

  const handleSelectPreset = (id: string): void => {
    const tool = toolKindOfId(id)

    if (!isNil(tool) && !isNil(props.onSelectTool)) {
      props.onSelectTool(tool)
      modelMenu.off()

      return
    }

    if (isNil(props.onSelect)) {
      draft.setPreset(id)
    } else {
      props.onSelect(id)
    }

    const row = currentRow(groups, id)

    if (!isNil(row)) {
      draft.rememberModel({ id, title: row.title, badge: row.badge ?? null, icon: row.icon })
    }

    modelMenu.off()
  }

  const isToolRow = !isNil(activeRow) || !isNil(current.toolKind)
  let quote: QuotePriceValues | null = props.quote ?? null

  if (isToolRow) {
    quote = null
  }

  const picker = (
    <Popover open={modelMenu.value} onOpenChange={handleOpenChange}>
      <ModelPickerTrigger
        model={current}
        title={triggerTitle(current, isCatalogLoading)}
        quote={quote}
        kind={kind}
        variant={props.variant}
        priceHint={props.priceHint}
        toolError={props.toolError}
      />
      <ModelPickerContent
        groups={groups}
        entries={entries}
        endpointNotices={catalog?.endpointNotices ?? []}
        selectedId={current.id}
        isBar={isBar}
        isWide={isWide}
        isFetching={isFetching}
        onRefresh={refresh.forceRefresh}
        onSelect={handleSelectPreset}
      />
    </Popover>
  )

  if (isBar) {
    return picker
  }

  return <div className="mt-4">{picker}</div>
}
