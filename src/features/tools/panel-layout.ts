import type { ToolPanelLayout } from './panels/types'

const BAR_CLASSES = 'flex flex-wrap items-center gap-3'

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

/**
 * One run verb for every tool in the bar.
 */
export function toolRunLabel(layout: ToolPanelLayout | undefined, label: string): string {
  if (toolPanelLayout(layout) === 'bar') {
    return 'Generate'
  }

  return label
}
