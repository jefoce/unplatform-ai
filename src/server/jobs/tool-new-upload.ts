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
import { downloadToolOutput } from './tool-output-download'
import { isRemoteToolOutput, resolveToolOutputFile } from './tool-output-files'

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

function firstValue<T>(fallback: T, candidates: readonly (T | undefined)[]): T {
  const found = candidates.find((candidate) => {
    return !isNil(candidate)
  })

  if (isNil(found)) {
    return fallback
  }

  return found
}

interface DownloadedResultParams {
  record: ToolRecord
  output: ToolRecordOutput
}

async function downloadedResult(params: DownloadedResultParams) {
  const { record, output } = params

  if (!isRemoteToolOutput(output.file)) {
    return null
  }

  return downloadToolOutput({ record, output })
}

async function uploadVersion(params: UploadVersionParams): Promise<SourceVersionResult> {
  const { record, output, upload, source } = params
  const downloaded = await downloadedResult({ record, output })
  const file = downloaded?.file ?? resolveToolOutputFile(output.file)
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
      width: firstValue(source.width, [downloaded?.width, output.width]),
      height: firstValue(source.height, [downloaded?.height, output.height]),
      hasAlpha: firstValue(source.hasAlpha, [downloaded?.hasAlpha, output.hasAlpha]),
      durationSec: firstValue(durationOf(source), [downloaded?.durationSec, output.durationSec]),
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
