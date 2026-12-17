'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { EndpointBadge } from '@/ui/EndpointBadge'

import { ModelOptionRow } from './model-option-row'
import {
  isSourceUnavailable,
  modelOptionLabel,
  toolOptionDescription,
  toolOptionDetail,
  toolSourceKey,
} from './tool-sources'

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
      description={source.reason ?? toolOptionDescription(source)}
      detail={toolOptionDetail(source)}
      leading={!isNil(source.badge) && <EndpointBadge badge={source.badge} />}
      isSelected={isSelected}
      isDisabled={isSourceUnavailable(source)}
      disabledReason={source.reason ?? undefined}
      isDownloadable={source.engine === 'builtin' && !source.installed}
      isOutdated={source.outdated}
      onSelect={handleSelect}
      onDownload={handleDownload}
    />
  )
}
