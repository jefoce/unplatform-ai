'use client'

import { toolEngineLine, toolSettingChips } from '@/core/tools/tool-settings'
import type { ToolRunView } from '@/features/tools/tool-run-types'

interface EditStripRunSettingsProps {
  run: ToolRunView
}

/**
 * Settings line under a live version row.
 * Null when the role has no settings to show.
 */
export function EditStripRunSettings(props: EditStripRunSettingsProps) {
  const { run } = props

  const line = toolEngineLine({
    role: run.role,
    engine: run.engine,
    inputs: run.inputs,
    modelId: null,
    endpointId: null,
  })

  const labels = toolSettingChips({
    role: run.role,
    engine: run.engine,
    inputs: run.inputs,
    modelId: null,
    engineLabel: line.engine,
    fps: null,
    resultSize: null,
  }).map((chip) => {
    return chip.label
  })

  if (labels.length === 0) {
    return null
  }

  return (
    <p data-run-settings="" className="truncate text-xxs text-fg-3">
      {labels.join(' · ')}
    </p>
  )
}
