import 'server-only'

import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { isRecordSource, type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { toolRunLabel } from '@/core/tools/tool-catalog'

import { getUpload } from '../repos/uploads'
import { resolveToolSource, type SourceImage } from '../tools/source'
import type { SourceVideo } from '../tools/video/source'
import { originalVersion, type SourceVersionResult } from './tool-item-build'
import { resolveToolOutputFile } from './tool-output-files'

interface UploadVersionParams {
  record: ToolRecord
  output: ToolRecordOutput
  upload: UploadItem
  source: SourceImage | SourceVideo
}

function durationOf(source: SourceImage | SourceVideo): number | undefined {
  if ('durationSec' in source) {
    return source.durationSec
  }

  return undefined
}

function uploadVersion(params: UploadVersionParams): SourceVersionResult {
  const { record, output, upload, source } = params
  const file = resolveToolOutputFile(output.file)
  let kind: 'image' | 'video' = 'image'

  if (upload.kind === 'video') {
    kind = 'video'
  }

  return {
    kind,
    sourceRecordId: null,
    upload,
    parent: originalVersion({ source }),
    parentNumber: null,
    resultPath: file,
    result: {
      id: randomUUID(),
      parentId: null,
      toolId: record.id,
      file,
      width: output.width ?? source.width,
      height: output.height ?? source.height,
      hasAlpha: output.hasAlpha ?? source.hasAlpha,
      durationSec: output.durationSec ?? durationOf(source),
      label: toolRunLabel(record.role, record.inputs),
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  }
}

interface UploadSourceParams {
  record: ToolRecord
  upload: UploadItem
}

async function resolveUploadSource(params: UploadSourceParams): Promise<SourceImage | SourceVideo> {
  const { record, upload } = params

  if (upload.kind === 'video') {
    return resolveToolSource({ record, fromVersionId: null, kind: 'video' })
  }

  return resolveToolSource({ record, fromVersionId: null, kind: 'image' })
}

/**
 * Turns an uploaded source plus its temp result into a two-version item.
 */
export async function uploadVersions(record: ToolRecord): Promise<SourceVersionResult | null> {
  if (isRecordSource(record.source)) {
    return null
  }

  const output = record.outputs.find((entry) => {
    return entry.role === 'primary'
  })

  if (isNil(output)) {
    return null
  }

  const upload = await getUpload(record.source.uploadId)

  if (isNil(upload)) {
    return null
  }

  const source = await resolveUploadSource({ record, upload })

  return uploadVersion({ record, output, upload, source })
}
