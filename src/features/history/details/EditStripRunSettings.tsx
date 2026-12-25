'use client'

import { isEmpty } from 'lodash-es'

import { toolEngineLine, toolModelIdOf, toolSettingChips } from '@/core/tools/tool-settings'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { isVideoEditRun } from '../edit-runs/edit-run-view'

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
    modelId: run.binding?.modelId ?? toolModelIdOf(run.inputs),
    endpointId: run.binding?.endpointId ?? null,
  })

  const labels = toolSettingChips({
    role: run.role,
    engine: run.engine,
    inputs: run.inputs,
    modelId: run.binding?.modelId ?? toolModelIdOf(run.inputs),
    engineLabel: line.engine,
    fps: null,
    resultSize: null,
  }).map((chip) => {
    return chip.label
  })

  // An edit has no tool settings. Its prompt and model show once it is a version.
  if (isEmpty(labels) || isVideoEditRun(run)) {
    return null
  }

  return (
    <p data-run-settings="" className="truncate text-xxs text-fg-3">
      {labels.join(' · ')}
    </p>
  )
}
