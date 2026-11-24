'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelStateLabel } from '@/features/models/model-state-label'
import { formatBytes } from '@/lib/format'

import { ModelOptionRow } from './model-option-row'
import { modelOptionLabel, toolSourceKey } from './tool-sources'

function optionDetail(source: ToolAvailabilityEntry) {
  if (source.engine === 'custom') {
    return 'Custom engine'
  }

  const state = source.installed ? 'installed' : 'absent'

  if (isNil(source.sizeBytes)) {
    return <ModelStateLabel state={state} className="text-fg-3" />
  }

  return (
    <>
      {formatBytes(source.sizeBytes)} · <ModelStateLabel state={state} className="text-fg-3" />
    </>
  )
}

interface ModelOptionProps {
  source: ToolAvailabilityEntry
  isSelected: boolean
  onSelect: (value: string) => void
  onDownload: (modelId: string) => void
}

export function ModelOption(props: ModelOptionProps) {
  const { source, isSelected } = props

  const handleSelect = () => {
    props.onSelect(toolSourceKey(source))
  }

  const handleDownload = () => {
    props.onDownload(source.modelId)
  }

  return (
    <ModelOptionRow
      title={modelOptionLabel(source)}
      description={null}
      detail={optionDetail(source)}
      isSelected={isSelected}
      isDisabled={false}
      isDownloadable={source.engine === 'builtin' && !source.installed}
      onSelect={handleSelect}
      onDownload={handleDownload}
    />
  )
}
