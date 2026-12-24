import { isNil } from 'lodash-es'

import { type PixelSize } from '@/core/media/geometry'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { TERMINAL_STATUSES } from '@/core/types'

import { type VideoGridItem } from './history-item'
import { posterSrc, recordCover, videoRef, videoSrc } from './record-media'
import { canonicalPrompt, itemHasAlpha, recordVersionCount } from './record-selectors'
import { toolViewOf } from './tool-view'

/** Only terminal records can be selected, active work cannot be acted on. */
function isSelectable(record: GenerationRecord): boolean {
  return TERMINAL_STATUSES.includes(record.status)
}

interface SizeOutput {
  width?: number | null
  height?: number | null
}

function pixelSizeOf(output: SizeOutput | null): PixelSize | null {
  if (isNil(output) || isNil(output.width) || isNil(output.height)) {
    return null
  }

  return { width: output.width, height: output.height }
}

/** Video record to one tile. */
export function videoItem(record: GenerationRecord): VideoGridItem {
  return {
    id: record.id,
    recordId: record.id,
    recordKind: 'video',
    status: record.status,
    createdAt: record.createdAt,
    favorite: record.favorite,
    width: record.output?.width ?? null,
    height: record.output?.height ?? null,
    thumbSrc: posterSrc(record) ?? '',
    mediaSrc: videoSrc(record),
    previewRef: videoRef(record),
    cover: recordCover(record),
    versionCount: recordVersionCount(record),
    hasAlpha: itemHasAlpha({ record, cover: recordCover(record), output: record.output ?? null }),
    modelTitle: record.preset.title,
    prompt: canonicalPrompt(record),
    costUsd: record.cost.actualUsd ?? record.cost.estimatedUsd,
    canSelect: isSelectable(record),
    source: record,
    tool: toolViewOf(record, pixelSizeOf(record.output ?? null)),
  }
}
