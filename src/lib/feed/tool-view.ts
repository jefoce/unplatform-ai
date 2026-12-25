import { isNil } from 'lodash-es'

import type { ToolItemView } from '@/core/feed/grid-item'
import { type PixelSize } from '@/core/media/geometry'
import { isRawId } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { type ImageRecord } from '@/core/schemas/image-record'
import type { ToolItemMeta } from '@/core/schemas/tool-item-meta'
import { toolEngineLine, toolSettingChips } from '@/core/tools/tool-settings'
import { uploadThumbUrl } from '@/lib/api/media-urls'

function sourceThumbOf(tool: ToolItemMeta): string {
  if (isNil(tool.sourceUploadId)) {
    return ''
  }

  return uploadThumbUrl(tool.sourceUploadId)
}

/**
 * Source name for a tool card, with the source version unless it is the original.
 */
export function sourceLabelOf(
  tool: Pick<ToolItemMeta, 'sourceTitle' | 'sourceVersionNumber'>,
): string {
  if (isNil(tool.sourceTitle) || isRawId(tool.sourceTitle)) {
    return 'from the source'
  }

  if (isNil(tool.sourceVersionNumber) || tool.sourceVersionNumber <= 1) {
    return `from ${tool.sourceTitle}`
  }

  return `from ${tool.sourceTitle} · V${tool.sourceVersionNumber}`
}

export function toolViewOf(
  record: GenerationRecord | ImageRecord,
  resultSize: PixelSize | null,
): ToolItemView | undefined {
  const tool = record.tool

  if (isNil(tool)) {
    return undefined
  }

  const line = toolEngineLine({
    role: tool.role,
    engine: tool.engine,
    inputs: tool.inputs,
    modelId: tool.modelId ?? null,
    endpointId: tool.endpointId ?? null,
  })

  const sourceThumbSrc = sourceThumbOf(tool)
  const sourceLabel = sourceLabelOf(tool)

  return {
    label: tool.label,
    engine: tool.engine,
    engineLine: line.model,
    endpointId: line.endpoint,
    sourceThumbSrc,
    sourceLabel,
    settings: toolSettingChips({
      role: tool.role,
      engine: tool.engine,
      inputs: tool.inputs,
      modelId: tool.modelId ?? null,
      engineLabel: line.engine,
      fps: tool.fps ?? null,
      resultSize,
    }),
    createdAt: record.createdAt,
  }
}
