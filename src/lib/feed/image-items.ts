import { isEmpty, isNil } from 'lodash-es'

import { IMAGE_RECORD_COUNT_MAX } from '@/core/constants'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { GridItemStatus } from '@/core/feed/grid-item'
import { aspectSize, type PixelSize } from '@/core/media/geometry'
import {
  type ImageOutput,
  type ImageOutputStatus,
  type ImageRecord,
  type ImageRecordStatus,
  isAttachedImage,
  isImageActive,
  isImageActiveStatus,
} from '@/core/schemas/image-record'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'

import { type ImageGridItem } from './history-item'
import { imageMediaSrc, recordCover, thumbSrc } from './record-media'
import {
  hasCoverAlpha,
  imageShareCount,
  itemHasAlpha,
  recordVersionCount,
} from './record-selectors'
import { toolViewOf } from './tool-view'

const isTerminalImageRecord = (status: ImageRecordStatus): boolean => {
  return !isImageActiveStatus(status)
}

/** Saved and failed outputs are selectable, pending ones stay locked. */
const isSelectableOutput = (status: ImageOutputStatus): boolean => {
  return status !== 'pending'
}

/**
 * Card title. A mask run is named after its tool, not the source model.
 */
function modelTitleOf(record: ImageRecord): string {
  if (isAttachedImage(record)) {
    return TOOL_CATALOG.mask.label
  }

  return record.preset.title
}

/**
 * Source version thumb of a mask run, empty for a plain image record.
 */
function attachedThumbOf(record: ImageRecord): string {
  const attached = record.attachedTo

  if (isNil(attached)) {
    return ''
  }

  const ref = editCoverRef({ recordId: attached.recordId, versionId: attached.versionId })

  return thumbSrc({ ref, version: record.updatedAt })
}

const terminalStatus = (status: ImageRecordStatus): GridItemStatus => {
  if (isImageActiveStatus(status)) {
    return status
  }

  if (status === 'cancelled') {
    return 'cancelled'
  }

  if (status === 'failed' || status === 'partial') {
    return 'failed'
  }

  return 'completed'
}

const costOf = (record: ImageRecord): number | null => {
  const total = record.cost.actualUsd ?? record.cost.estimatedUsd

  if (isNil(total)) {
    return null
  }

  return total / imageShareCount(record)
}

function imageOutputSize(output: ImageOutput): PixelSize | null {
  if (output.status !== 'saved') {
    return null
  }

  return { width: output.width, height: output.height }
}

function outputImageItem(record: ImageRecord, output: ImageOutput): ImageGridItem {
  const base = {
    id: output.id,
    recordId: record.id,
    recordKind: 'image' as const,
    createdAt: record.createdAt,
    modelTitle: modelTitleOf(record),
    prompt: record.input.prompt,
    costUsd: costOf(record),
    canSelect: isSelectableOutput(output.status),
    source: record,
    output,
    tool: toolViewOf(record, imageOutputSize(output)),
  }

  if (output.status === 'pending') {
    const size = aspectSize(record.input.aspectRatio)

    return {
      ...base,
      status: terminalStatus(record.status),
      favorite: false,
      width: size.width,
      height: size.height,
      thumbSrc: attachedThumbOf(record),
      mediaSrc: '',
      previewRef: '',
      cover: null,
      versionCount: recordVersionCount(record),
      hasAlpha: hasCoverAlpha(record),
    }
  }

  if (output.status === 'failed') {
    return {
      ...base,
      status: 'failed',
      favorite: false,
      width: null,
      height: null,
      thumbSrc: attachedThumbOf(record),
      mediaSrc: '',
      previewRef: '',
      cover: null,
      versionCount: recordVersionCount(record),
      hasAlpha: hasCoverAlpha(record),
    }
  }

  const cover = recordCover(record)
  const ref = cover ?? `images/${output.file}`

  return {
    ...base,
    status: 'completed',
    favorite: output.favorite,
    width: output.width,
    height: output.height,
    thumbSrc: thumbSrc({ ref, version: record.updatedAt }),
    mediaSrc: imageMediaSrc(ref),
    previewRef: ref,
    cover,
    versionCount: recordVersionCount(record),
    hasAlpha: itemHasAlpha({ record, cover, output }),
  }
}

function placeholderItem(record: ImageRecord, index: number): ImageGridItem {
  const size = aspectSize(record.input.aspectRatio)

  return {
    id: `${record.id}:${index}`,
    recordId: record.id,
    recordKind: 'image',
    status: terminalStatus(record.status),
    createdAt: record.createdAt,
    favorite: false,
    width: size.width,
    height: size.height,
    thumbSrc: attachedThumbOf(record),
    mediaSrc: '',
    previewRef: '',
    cover: null,
    versionCount: recordVersionCount(record),
    hasAlpha: hasCoverAlpha(record),
    modelTitle: modelTitleOf(record),
    prompt: record.input.prompt,
    costUsd: costOf(record),
    canSelect: isTerminalImageRecord(record.status),
    source: record,
    output: null,
  }
}

interface ImageItemsCache {
  all?: ImageGridItem[]
  favorite?: ImageGridItem[]
}

const imageItemsCache = new WeakMap<ImageRecord, ImageItemsCache>()

/** Image record to one tile per output, with legacy count placeholders when none exist. */
export function imageItems(record: ImageRecord, isFavoriteOnly = false): ImageGridItem[] {
  const cache = imageItemsCache.get(record) ?? {}
  const cached = isFavoriteOnly ? cache.favorite : cache.all

  if (!isNil(cached)) {
    return cached
  }

  const items = buildImageItems(record, isFavoriteOnly)

  if (isFavoriteOnly) {
    cache.favorite = items
  } else {
    cache.all = items
  }

  imageItemsCache.set(record, cache)

  return items
}

function buildImageItems(record: ImageRecord, isFavoriteOnly: boolean): ImageGridItem[] {
  if (isFavoriteOnly) {
    return record.outputs
      .filter((output) => {
        return output.status === 'saved' && output.favorite
      })
      .map((output) => {
        return outputImageItem(record, output)
      })
  }

  if (!isEmpty(record.outputs)) {
    return record.outputs.map((output) => {
      return outputImageItem(record, output)
    })
  }

  const count = Math.max(1, Math.min(record.input.count, IMAGE_RECORD_COUNT_MAX))
  const isPending = isImageActive(record)

  if (!isPending) {
    return [placeholderItem(record, 0)]
  }

  return Array.from({ length: count }, (_, index) => {
    return placeholderItem(record, index)
  })
}
