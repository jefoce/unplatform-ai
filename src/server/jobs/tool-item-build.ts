import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { PRICING_VERSION } from '@/core/constants'
import { displayNameOf, isRawId } from '@/core/record-source'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageOutputMediaType, ImageRecord } from '@/core/schemas/image-record'
import type { ToolItemMeta } from '@/core/schemas/tool-item-meta'
import { isRecordSource, type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { toolRunLabel } from '@/core/tools/tool-catalog'
import { toolModelIdOf } from '@/core/tools/tool-settings'

import { appendEditVersion } from '../edits/append-version'
import { syncRecordEditSummary } from '../edits/record-summary'
import { editRecordDir, editVersionFileName, editVersionRef } from '../fs/edit-files'
import { copyAtomic } from '../fs/export-files'
import { resolveMediaRef } from '../fs/media-ref'
import { saveEditStack } from '../repos/edit-stacks'
import { saveVersionGrade } from '../repos/grades'
import type { SourceImage } from '../tools/source'
import type { SourceVideo } from '../tools/video/source'

export const MEDIA_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
} satisfies Record<string, ImageOutputMediaType>

export const ZERO_IMAGE_COST = {
  currency: 'USD',
  unit: 'image',
  estimatedUsd: 0,
  actualUsd: 0,
  priceSource: 'local',
  billed: false,
  pricingVersion: PRICING_VERSION,
} as const

export const ZERO_GENERATION_COST = {
  currency: 'USD',
  pricePerSec: 0,
  priceSource: 'local',
  estimatedUsd: 0,
  actualUsd: 0,
  isByok: null,
  billed: false,
  pricingVersion: PRICING_VERSION,
} as const

/**
 * Source and result versions to copy. `resultPath` holds an absolute file
 * when the result is not a stored media ref.
 */
export interface SourceVersionResult {
  kind: 'image' | 'video'
  sourceRecordId: string | null
  upload?: UploadItem
  parent: EditVersion | null
  parentNumber: number | null
  result: EditVersion
  resultPath?: string
}

export interface NewItem {
  recordId: string
  output: ToolRecordOutput
}

export interface BuildItemParams {
  record: ToolRecord
  versions: SourceVersionResult
}

interface BuildVersionParams extends BuildItemParams {
  recordId: string
}

interface CopyVersionParams {
  recordId: string
  version: EditVersion
  parentId: string | null
  toolId: string
  label: string
  sourcePath?: string
}

interface SaveStackParams {
  recordId: string
  root: EditVersion | null
  version: EditVersion
}

async function copyVersion(params: CopyVersionParams): Promise<EditVersion> {
  const { recordId, version, parentId, toolId, label, sourcePath } = params
  const absolutePath = sourcePath ?? (await resolveMediaRef(version.file.split('/'))).absolutePath
  const ext = path.extname(absolutePath)
  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext })
  const dir = editRecordDir(recordId)

  await fs.mkdir(dir, { recursive: true })
  await copyAtomic(absolutePath, path.join(dir, name))

  return {
    id: versionId,
    parentId,
    toolId,
    file: editVersionRef({ recordId, name }),
    width: version.width,
    height: version.height,
    hasAlpha: version.hasAlpha,
    durationSec: version.durationSec,
    label,
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

export async function saveStack(params: SaveStackParams): Promise<void> {
  const { recordId, root, version } = params

  if (isNil(root)) {
    await saveEditStack({ recordId, coverId: version.id, versions: [version] })
    await syncRecordEditSummary(recordId)

    return
  }

  await appendEditVersion({ recordId, root, version, parentId: root.id })
}

export async function versionPair(
  params: BuildVersionParams,
): Promise<[EditVersion | null, EditVersion]> {
  const { record, recordId, versions } = params
  const { parent, result } = versions
  let v1: EditVersion | null = null

  if (!isNil(parent)) {
    v1 = await copyVersion({
      recordId,
      version: parent,
      parentId: null,
      toolId: 'original',
      label: 'Original',
    })
  }

  const v2 = await copyVersion({
    recordId,
    version: result,
    parentId: v1?.id ?? null,
    toolId: record.id,
    label: result.label,
    sourcePath: versions.resultPath,
  })

  await saveVersionGrade(v2.id, record.grade)

  return [v1, v2]
}

export async function resultAbsolutePath(versions: SourceVersionResult): Promise<string> {
  if (!isNil(versions.resultPath)) {
    return versions.resultPath
  }

  return (await resolveMediaRef(versions.result.file.split('/'))).absolutePath
}

export interface OriginalVersionParams {
  source: SourceImage | SourceVideo
}

export function originalVersion(params: OriginalVersionParams): EditVersion {
  const { source } = params
  let durationSec: number | undefined

  if ('durationSec' in source) {
    durationSec = source.durationSec
  }

  return {
    id: randomUUID(),
    parentId: null,
    toolId: 'original',
    file: source.ref,
    width: source.width,
    height: source.height,
    hasAlpha: source.hasAlpha,
    durationSec,
    label: 'Original',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

interface ToolItemMetaParams {
  record: ToolRecord
  source: ImageRecord | GenerationRecord | null
  upload: UploadItem | undefined
  sourceVersionNumber: number | null
}

function sourceUploadIdOf(record: ToolRecord): string | null {
  if (isRecordSource(record.source)) {
    return null
  }

  return record.source.uploadId
}

function uploadNameOf(upload: UploadItem | undefined): string | null {
  const name = upload?.originalName ?? null

  if (isNil(name) || isRawId(name.replace(/\.[^.]+$/, ''))) {
    return null
  }

  return name
}

function sourceTitleOf(
  source: ImageRecord | GenerationRecord | null,
  upload: UploadItem | undefined,
): string | null {
  if (isNil(source)) {
    return uploadNameOf(upload)
  }

  return displayNameOf(source)
}

/**
 * Tool settings the finished record keeps, copied off the live tool record.
 */
export function toolItemMeta(params: ToolItemMetaParams): ToolItemMeta {
  const { record, source, upload, sourceVersionNumber } = params

  return {
    role: record.role,
    engine: record.engine,
    label: toolRunLabel(record.role, record.inputs),
    modelId: record.binding?.modelId ?? toolModelIdOf(record.inputs),
    endpointId: record.binding?.endpointId ?? null,
    inputs: record.inputs,
    sourceTitle: sourceTitleOf(source, upload),
    sourceVersionNumber,
    sourceUploadId: sourceUploadIdOf(record),
    fps: record.outputs[0]?.fps ?? null,
  }
}
