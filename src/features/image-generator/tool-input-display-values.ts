import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { flattenVersionTree } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecordSource, ToolUploadSource } from '@/core/schemas/tool-record'
import { thumbUrl, uploadThumbUrl } from '@/lib/api/media-urls'
import { type ImageGridItem, imageItems, videoItem } from '@/lib/feed/output-items'

import type { ToolInputDisplay } from './tool-input-display-types'
import type { ToolModeInput } from './tool-mode-store'

const NO_DISPLAY: ToolInputDisplay = {
  title: null,
  thumbSrc: null,
  versionCount: 0,
  versionNumber: null,
  imageItem: null,
}

function versionNumberOf(versions: readonly EditVersion[], versionId: string): number | null {
  const row = flattenVersionTree(versions).find((candidate) => {
    return candidate.version.id === versionId
  })

  return row?.number ?? null
}

interface TitleParams {
  input: ToolModeInput
  image: ImageRecord | null | undefined
  generation: GenerationRecord | null | undefined
  versionNumber: number | null
}

function titleOf(params: TitleParams): string | null {
  const { input, image, generation, versionNumber } = params

  let title: string | null = input.title

  if (!isNil(image)) {
    title = image.preset.title
  }

  if (!isNil(generation)) {
    title = generation.preset.title
  }

  if (isNil(title) || isNil(versionNumber)) {
    return title
  }

  return `${title} \u00b7 V${String(versionNumber)}`
}

function imageItemOf(
  record: ImageRecord | null | undefined,
  outputId: string | undefined,
): ImageGridItem | null {
  if (isNil(record)) {
    return null
  }

  const items = imageItems(record)

  const matched = items.find((item) => {
    return item.id === outputId
  })

  return matched ?? items[0] ?? null
}

interface ThumbParams {
  recordId: string | null
  versionId: string | null
  fallback: string | null
}

function thumbOf(params: ThumbParams): string | null {
  const { recordId, versionId, fallback } = params

  if (isNil(recordId) || isNil(versionId)) {
    return fallback
  }

  return thumbUrl({ ref: editCoverRef({ recordId, versionId }) })
}

interface UploadDisplayParams {
  input: ToolModeInput
  source: ToolUploadSource
  stack: EditStack | null | undefined
}

function uploadDisplay(params: UploadDisplayParams): ToolInputDisplay {
  const { input, source, stack } = params
  const versionId = input.versionId ?? stack?.coverId ?? null

  return {
    title: input.title,
    thumbSrc: uploadThumbUrl(source.uploadId),
    versionCount: versionCountOf(stack),
    versionNumber: versionNumberIf(stack, versionId),
    imageItem: null,
  }
}

interface UploadDisplayOfParams {
  input: ToolModeInput | null
  source: ToolUploadSource | null
  stack: EditStack | null | undefined
}

export function uploadDisplayOf(params: UploadDisplayOfParams): ToolInputDisplay {
  const { input, source, stack } = params

  if (isNil(input) || isNil(source)) {
    return NO_DISPLAY
  }

  return uploadDisplay({ input, source, stack })
}

function versionNumberIf(
  stack: EditStack | null | undefined,
  versionId: string | null,
): number | null {
  if (isNil(stack) || isNil(versionId)) {
    return null
  }

  return versionNumberOf(stack.versions, versionId)
}

function fallbackThumbOf(
  imageItem: ImageGridItem | null,
  generation: GenerationRecord | null | undefined,
): string | null {
  if (!isNil(imageItem)) {
    return imageItem.thumbSrc
  }

  if (!isNil(generation)) {
    return videoItem(generation).thumbSrc
  }

  return null
}

function versionCountOf(stack: EditStack | null | undefined): number {
  if (isNil(stack)) {
    return 0
  }

  return stack.versions.length
}

interface RecordDisplayParams {
  input: ToolModeInput | null
  source: ToolRecordSource
  recordId: string | null
  versionId: string | null
  image: ImageRecord | null | undefined
  generation: GenerationRecord | null | undefined
  stack: EditStack | null | undefined
}

export function recordDisplay(params: RecordDisplayParams): ToolInputDisplay {
  const { input, source, recordId, versionId, image, generation, stack } = params
  const versionNumber = versionNumberIf(stack, versionId)
  const imageItem = imageItemOf(image, source.outputId)
  const fallbackThumb = fallbackThumbOf(imageItem, generation)

  let title: string | null = null

  if (!isNil(input)) {
    title = titleOf({ input, image, generation, versionNumber })
  }

  return {
    title,
    thumbSrc: thumbOf({ recordId, versionId, fallback: fallbackThumb }),
    versionCount: versionCountOf(stack),
    versionNumber,
    imageItem,
  }
}
