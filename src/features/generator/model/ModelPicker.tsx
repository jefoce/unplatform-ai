'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useBoolean } from '@/lib/use-boolean'
import { useMediaQuery } from '@/lib/use-media-query'
import { Popover } from '@/ui/Popover'
import type { QuotePriceValues } from '@/ui/Price'

import { ModelPickerContent } from './ModelPickerContent'
import { ModelPickerTrigger, type ModelPickerVariant } from './ModelPickerTrigger'
import { type PickerKind, type PickerRow, toolKindOfId } from './picker-groups'
import { currentRow } from './picker-view'
import { useCatalogRefresh } from './use-catalog-refresh'
import { type PickerDraft } from './use-model-picker'
import { usePickerSelection } from './use-picker-selection'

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

export interface ModelPickerProps {
  models?: readonly PickerModel[]

  /**
   * Replaces the catalog rows, for a mode that offers only some models.
   */
  catalogEntries?: readonly CatalogEntry[]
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
export function ModelPicker(props: ModelPickerProps) {
  const { kind = 'video', variant } = props
  const modelMenu = useBoolean()
  const refresh = useCatalogRefresh()
  const isWide = useMediaQuery('(min-width: 900px)')
  const selection = usePickerSelection(props)
  const { groups, entries, current, draft, catalog, isCatalogLoading } = selection
  const isBar = variant === 'bar'

  const handleOpenChange = (isOpen: boolean): void => {
    modelMenu.set(isOpen)

    if (isOpen) {
      refresh.refresh()
    }
  }

  const handleSelectPreset = (id: string): void => {
    modelMenu.off()

    const tool = toolKindOfId(id)

    if (!isNil(tool) && !isNil(props.onSelectTool)) {
      props.onSelectTool(tool)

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
  }

  // A tool has no model quote.
  let quote: QuotePriceValues | null = props.quote ?? null

  if (selection.isTool) {
    quote = null
  }

  const picker = (
    <Popover open={modelMenu.value} onOpenChange={handleOpenChange}>
      <ModelPickerTrigger
        model={current}
        title={triggerTitle(current, isCatalogLoading)}
        quote={quote}
        kind={kind}
        variant={variant}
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
        isFetching={refresh.isFetching || selection.isValidating}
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
