'use client'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ToolModelChip } from '../generate/ToolModelChip'

interface VideoToolModelProps {
  sources: ToolAvailabilityEntry[]
  source: ToolAvailabilityEntry | null
  onSelect: (key: string) => void
  onDownloadModels: (modelIds: string[]) => void
}

/**
 * Equal-width model chip for one video tool parameter row.
 */
export function VideoToolModel(props: VideoToolModelProps) {
  const handleDownload = (modelId: string): void => {
    props.onDownloadModels([modelId])
  }

  return (
    <ToolModelChip
      variant="panel"
      listLabel="Model"
      sources={props.sources}
      selected={props.source}
      onSelect={props.onSelect}
      onDownload={handleDownload}
    />
  )
}
