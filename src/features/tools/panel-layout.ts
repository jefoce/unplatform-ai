import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import type { ToolPanelLayout } from './panels/types'

const BAR_CLASSES = 'flex flex-wrap items-center gap-3'

const TOOL_PANEL_WIDTH_CLASS = 'w-72'

export const TOOL_PANEL_CLASSES = `${TOOL_PANEL_WIDTH_CLASS} space-y-2`
export const TOOL_PANEL_ROOMY_CLASSES = `${TOOL_PANEL_WIDTH_CLASS} space-y-3`

interface ToolPanelClassParams {
  layout: ToolPanelLayout | undefined
  panel: string
}

function toolPanelLayout(layout: ToolPanelLayout | undefined): ToolPanelLayout {
  return layout ?? 'panel'
}

/**
 * Panel column by default, compact wrap row in the bar.
 * Callers pass the same sections either way.
 */
export function toolPanelClass(params: ToolPanelClassParams): string {
  const { layout, panel } = params

  if (toolPanelLayout(layout) === 'bar') {
    return BAR_CLASSES
  }

  return panel
}

interface ToolRunLabelParams {
  layout?: ToolPanelLayout
  item: HistoryItem
  label: string
}

/**
 * Video runs use one Generate verb in the bar, image runs keep their own.
 */
export function toolRunLabel(params: ToolRunLabelParams): string {
  const { layout, item, label } = params

  if (isVideoItem(item) && toolPanelLayout(layout) === 'bar') {
    return 'Generate'
  }

  return label
}
