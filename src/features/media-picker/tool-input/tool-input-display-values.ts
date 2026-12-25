import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { editStackSummary } from '@/core/edits/stack-summary'
import { versionNumberFor } from '@/core/edits/version-tree'
import { canCarryAlpha } from '@/core/media/media-kinds'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { type ToolRecordSource, type ToolUploadSource } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { mediaUrl, thumbUrl, uploadThumbUrl } from '@/lib/api/media-urls'
import { type ImageGridItem } from '@/lib/feed/history-item'
import { imageItems } from '@/lib/feed/image-items'
import { videoItem } from '@/lib/feed/video-item'

import type { ToolInputDisplay, ToolInputUpload } from './tool-input-display-types'

const NO_DISPLAY: ToolInputDisplay = {
  title: null,
  thumbSrc: null,
  versionCount: 0,
  versionNumber: null,
  imageItem: null,
  upload: null,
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

interface UploadInputParams {
  uploadId: string
  upload: UploadItem | null | undefined
}

function uploadInputOf(params: UploadInputParams): ToolInputUpload | null {
  const { uploadId, upload } = params

  if (isNil(upload)) {
    return null
  }

  const width = upload.width ?? 0
  const height = upload.height ?? 0

  if (width <= 0 || height <= 0) {
    return null
  }

  return {
    uploadId,
    src: mediaUrl(`uploads/${uploadId}`),
    width,
    height,
    hasAlpha: canCarryAlpha(upload.originalName),
  }
}

interface UploadDisplayParams {
  input: ToolModeInput
  source: ToolUploadSource
  stack: EditStack | null | undefined
  upload: UploadItem | null | undefined
}

function uploadDisplay(params: UploadDisplayParams): ToolInputDisplay {
  const { input, source, stack, upload } = params
  const versionId = input.versionId ?? stack?.coverId ?? null

  return {
    title: input.title,
    thumbSrc: uploadThumbUrl(source.uploadId),
    versionCount: versionCountOf(stack),
    versionNumber: versionNumberIf(stack, versionId),
    imageItem: null,
    upload: uploadInputOf({ uploadId: source.uploadId, upload }),
  }
}

interface UploadDisplayOfParams {
  input: ToolModeInput | null
  source: ToolUploadSource | null
  stack: EditStack | null | undefined
  upload: UploadItem | null | undefined
}

export function uploadDisplayOf(params: UploadDisplayOfParams): ToolInputDisplay {
  const { input, source, stack, upload } = params

  if (isNil(input) || isNil(source)) {
    return NO_DISPLAY
  }

  return uploadDisplay({ input, source, stack, upload })
}

function versionNumberIf(
  stack: EditStack | null | undefined,
  versionId: string | null,
): number | null {
  if (isNil(stack) || isNil(versionId)) {
    return null
  }

  return versionNumberFor(stack.versions, versionId)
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

  return editStackSummary(stack).count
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
    upload: null,
  }
}
