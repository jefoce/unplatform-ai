'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelStateLabel } from '@/features/models/model-state-label'
import { EndpointBadge } from '@/ui/EndpointBadge'

import { ModelOptionRow } from './model-option-row'
import { isSourceUnavailable, modelOptionLabel, toolSourceKey } from './tool-sources'

function optionDetail(source: ToolAvailabilityEntry) {
  if (source.engine === 'custom') {
    return source.reason ?? 'Custom engine'
  }

  const state = source.installed ? 'installed' : 'absent'

  return <ModelStateLabel state={state} className="text-fg-3" />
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
      leading={!isNil(source.badge) && <EndpointBadge badge={source.badge} />}
      isSelected={isSelected}
      isDisabled={isSourceUnavailable(source)}
      disabledReason={source.reason ?? undefined}
      isDownloadable={source.engine === 'builtin' && !source.installed}
      onSelect={handleSelect}
      onDownload={handleDownload}
    />
  )
}
