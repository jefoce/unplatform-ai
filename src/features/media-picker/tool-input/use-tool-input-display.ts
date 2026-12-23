'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { RecordKind } from '@/core/feed/grid-item'
import { type GenerationRecord, GenerationRecordSchema } from '@/core/schemas/generation-record'
import { type ImageRecord, ImageRecordSchema } from '@/core/schemas/image-record'
import {
  isRecordSource,
  type ToolRecordSource,
  type ToolSource,
  type ToolUploadSource,
} from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { getEditStack } from '@/lib/api/edits'
import { fetchGenerationsByIds, fetchUploadsByIds } from '@/lib/api/generations'
import { fetchImagePage, imagePageKey } from '@/lib/api/images'
import { editStackKey } from '@/lib/api/swr-keys'

import type { ToolInputDisplay } from './tool-input-display-types'
import { recordDisplay, uploadDisplayOf } from './tool-input-display-values'

async function loadImageRecord(recordId: string): Promise<ImageRecord | null> {
  const page = await fetchImagePage(imagePageKey({ ids: [recordId] }))
  const parsed = ImageRecordSchema.safeParse(page.items[0])

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

async function loadGenerationRecord(recordId: string): Promise<GenerationRecord | null> {
  const page = await fetchGenerationsByIds([recordId])
  const parsed = GenerationRecordSchema.safeParse(page.items[0])

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

interface RecordKeys {
  image: [string, string] | null
  video: [string, string] | null
  stack: string | null
}

interface RecordKeysParams {
  recordId: string | null
  recordKind: RecordKind | null
}

function recordKeysOf(params: RecordKeysParams): RecordKeys {
  const { recordId, recordKind } = params

  if (isNil(recordId)) {
    return { image: null, video: null, stack: null }
  }

  let image: [string, string] | null = null
  let video: [string, string] | null = null
  const stack: string = editStackKey(recordId)

  if (recordKind === 'image') {
    image = ['tool-input-image', recordId]
  }

  if (recordKind === 'video') {
    video = ['tool-input-video', recordId]
  }

  return { image, video, stack }
}

async function loadImageIf(recordId: string | null): Promise<ImageRecord | null> {
  if (isNil(recordId)) {
    return null
  }

  return loadImageRecord(recordId)
}

async function loadGenerationIf(recordId: string | null): Promise<GenerationRecord | null> {
  if (isNil(recordId)) {
    return null
  }

  return loadGenerationRecord(recordId)
}

async function loadStackIf(recordId: string | null) {
  if (isNil(recordId)) {
    return null
  }

  return getEditStack(recordId)
}

function uploadKeyOf(uploadId: string | null): [string, string] | null {
  if (isNil(uploadId)) {
    return null
  }

  return ['tool-input-upload', uploadId]
}

function useUploadItem(uploadId: string | null): UploadItem | null {
  const key = uploadKeyOf(uploadId)

  const { data } = useSWR(key, () => {
    return loadUploadIf(uploadId)
  })

  return data ?? null
}

async function loadUploadIf(uploadId: string | null): Promise<UploadItem | null> {
  if (isNil(uploadId)) {
    return null
  }

  const items = await fetchUploadsByIds([uploadId])

  return items[0] ?? null
}

function isRecordSourceOf(source: ToolSource | null): source is ToolRecordSource {
  if (isNil(source)) {
    return false
  }

  return isRecordSource(source)
}

function isUploadSource(source: ToolSource | null): source is ToolUploadSource {
  return !isNil(source) && 'uploadId' in source
}

function uploadSourceOf(source: ToolSource | null): ToolUploadSource | null {
  if (!isUploadSource(source)) {
    return null
  }

  return source
}

/**
 * Readable name, thumb and version of the media picked for a tool run.
 * Unknown records fall back to the stored title, never to an id.
 */
export function useToolInputDisplay(input: ToolModeInput | null): ToolInputDisplay {
  const source = input?.source ?? null
  const isRecord = isRecordSourceOf(source)

  let versionId: string | null = null
  let recordId: string | null = null
  let recordKind: RecordKind | null = null

  if (!isNil(input)) {
    versionId = input.versionId
  }

  if (isRecord) {
    recordId = source.recordId

    if (source.recordKind !== 'unknown') {
      recordKind = source.recordKind
    }
  } else if (!isNil(input)) {
    recordId = input.recordId
  }

  const keys = recordKeysOf({ recordId, recordKind })

  const { data: image } = useSWR(keys.image, () => {
    return loadImageIf(recordId)
  })

  const { data: generation } = useSWR(keys.video, () => {
    return loadGenerationIf(recordId)
  })

  const { data: stack } = useSWR(keys.stack, () => {
    return loadStackIf(recordId)
  })

  const uploadSource = uploadSourceOf(source)
  const uploadId = uploadSource?.uploadId ?? null
  const upload = useUploadItem(uploadId)

  if (!isRecord) {
    return uploadDisplayOf({ input, source: uploadSource, stack, upload })
  }

  return recordDisplay({
    input,
    source,
    recordId,
    versionId,
    image,
    generation,
    stack,
  })
}
