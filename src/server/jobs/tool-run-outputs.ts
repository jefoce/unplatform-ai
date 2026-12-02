import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { TOOL_OUTPUT_MIN_BYTES } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { UpaiJob } from '@/core/protocol/upai'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolOutput, type ToolRecord } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'
import type { ToolOutput as RunOutput } from '@/core/tools/tool-output'
import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'

import { appendEditVersion } from '../edits/append-version'
import {
  editMaskFileName,
  editRecordDir,
  editVersionFileName,
  editVersionRef,
} from '../edits/edit-files'
import { copyAtomic } from '../fs/export-files'
import { removeTempDir } from '../fs/temp-dir'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { STORAGE_TMP_DIR } from '../paths'
import { toolRunId } from '../tools/common'
import { resolveToolSource, rootVersion, type SourceImage } from '../tools/source'
import { probeVideo } from '../tools/video/frames'
import type { SourceVideo } from '../tools/video/source'

function isSourceVideo(source: SourceImage | SourceVideo): source is SourceVideo {
  return 'durationSec' in source
}

function kindOf(job: UpaiJob): MediaKind {
  if (isOneOf(MEDIA_KINDS, job.kind)) {
    return job.kind
  }

  return 'image'
}

/**
 * Tool outputs from one finished remote job.
 */
export function outputsOf(job: UpaiJob, role: ToolRole): ToolOutput[] {
  const kind = kindOf(job)

  return (job.urls ?? []).map((file, index) => {
    const isExtraMattingOutput = role === 'remove_background' && index > 0
    const outputRole = isExtraMattingOutput ? 'mask' : 'primary'

    const fps = job.outputs?.[index]?.fps

    return { index, kind, file, role: outputRole, fps }
  })
}

function normalizeExt(ext: string): string {
  const trimmed = ext.replace(/^\./, '').toLowerCase()

  if (trimmed === 'jpeg') {
    return 'jpg'
  }

  return trimmed
}

/**
 * The folder a run copies its finished outputs into.
 */
export function runTempDirPath(toolRunId: string): string {
  return path.join(STORAGE_TMP_DIR, toolRunId)
}

/**
 * The folder one tool run decodes and encodes in.
 * Keyed by the tool record, so a new run never inherits an old run's frames.
 */
export function runScratchDirPath(toolId: string): string {
  return path.join(STORAGE_TMP_DIR, `run-${toolId}`)
}

/**
 * Creates the scratch folder a run writes into and returns its absolute path.
 */
export async function runTempDir(toolRunId: string): Promise<string> {
  const dir = runTempDirPath(toolRunId)

  await fs.mkdir(dir, { recursive: true })

  return dir
}

export interface WriteRunTempFileParams {
  recordId: string
  ext: string
  data: Buffer
}

/**
 * Writes one runner result to the tool temp folder and returns its absolute path.
 */
export async function writeRunTempFile(params: WriteRunTempFileParams): Promise<string> {
  const { recordId, ext, data } = params
  const dir = await runTempDir(recordId)
  const file = path.join(/*turbopackIgnore: true*/ dir, `${randomUUID()}.${normalizeExt(ext)}`)

  await fs.writeFile(file, data)

  return file
}

export interface CopyRunTempFileParams {
  recordId: string
  source: string
}

/**
 * Copies an encoded file into the tool temp folder and returns its absolute path.
 */
export async function copyRunTempFile(params: CopyRunTempFileParams): Promise<string> {
  const { recordId, source } = params
  const dir = await runTempDir(recordId)
  const file = path.join(dir, `${randomUUID()}${path.extname(source)}`)

  await copyAtomic(source, file)

  return file
}

interface CopyMasksParams {
  recordId: string
  versionId: string
  dir: string
  masks: string[] | undefined
}

async function copyMasks(params: CopyMasksParams): Promise<string[] | undefined> {
  const { recordId, versionId, dir, masks } = params

  if (isNil(masks) || masks.length === 0) {
    return undefined
  }

  const refs: string[] = []

  for (const [index, mask] of masks.entries()) {
    const name = editMaskFileName({ versionId, index, ext: path.extname(mask) })

    await copyAtomic(mask, path.join(dir, name))
    refs.push(editVersionRef({ recordId, name }))
  }

  return refs
}

export interface WriteRunOutputsParams {
  record: ToolRecord
  outputs: RunOutput[]
}

/**
 * Upload sources have no stack to append to. Keep the temp file so the
 * new item builder can copy it as the result version.
 */
function storeUploadOutput(output: RunOutput): ToolOutput[] {
  return [
    {
      index: 0,
      kind: output.kind,
      file: output.file,
      role: 'primary',
      width: output.width,
      height: output.height,
      durationSec: output.durationSec,
      hasAlpha: output.hasAlpha,
      epUsed: output.epUsed,
    },
  ]
}

interface RunSourceParams {
  record: ToolRecord
  fromVersionId: string | null
}

async function runSource(params: RunSourceParams): Promise<SourceImage | SourceVideo> {
  const { record, fromVersionId } = params

  if (isVideoToolRole(record.role)) {
    return resolveToolSource({ record, fromVersionId, kind: 'video' })
  }

  return resolveToolSource({ record, fromVersionId, kind: 'image' })
}

/**
 * Rejects an empty or broken tool result before it becomes a version.
 * Video size comes from the encoded file, never the source.
 */
export async function checkRunOutput(output: RunOutput): Promise<RunOutput> {
  try {
    const stats = await fs.stat(output.file)

    if (stats.size < TOOL_OUTPUT_MIN_BYTES[output.kind]) {
      throw new Error('The tool produced an empty file')
    }

    if (output.kind === 'video') {
      const info = await probeVideo(output.file)

      return {
        ...output,
        width: info.width,
        height: info.height,
        durationSec: info.durationSec,
      }
    }

    const meta = await sharpQueue.run(() => {
      return sharp(output.file, SHARP_INPUT_OPTIONS).metadata()
    })

    if (isNil(meta.format) || isNil(meta.width) || isNil(meta.height)) {
      throw new Error('The tool produced an unreadable image')
    }

    return output
  } catch (error) {
    await fs.unlink(output.file).catch(() => {
      return null
    })

    throw error
  }
}

/**
 * Stores the temp files of one local run as one edit version under its lock.
 */
export async function writeRunOutputs(params: WriteRunOutputsParams): Promise<ToolOutput[]> {
  const { record, outputs } = params
  const raw = outputs[0]

  if (isNil(raw)) {
    return []
  }

  const output = await checkRunOutput(raw)

  if (!isRecordSource(record.source)) {
    return storeUploadOutput(output)
  }

  const recordId = toolRunId(record)
  const source = await runSource({ record, fromVersionId: record.fromVersionId ?? null })

  const versionId = randomUUID()
  const dir = editRecordDir(recordId)

  await fs.mkdir(dir, { recursive: true })

  const name = editVersionFileName({ versionId, ext: path.extname(output.file) })
  const file = path.join(dir, name)

  await copyAtomic(output.file, file)

  const masks = await copyMasks({ recordId, versionId, dir, masks: output.masks })
  const width = output.width ?? source.width
  const height = output.height ?? source.height
  let durationSec = output.durationSec

  if (isNil(durationSec) && isSourceVideo(source)) {
    durationSec = source.durationSec
  }

  const version: EditVersion = {
    id: versionId,
    parentId: null,
    toolId: record.id,
    file: editVersionRef({ recordId, name }),
    width,
    height,
    hasAlpha: output.hasAlpha ?? source.hasAlpha,
    durationSec,
    masks,
    epUsed: output.epUsed,
    label: output.label ?? toolLabelForRole(record.role),
    createdAt: new Date().toISOString(),
    status: 'completed',
  }

  await appendEditVersion({
    recordId,
    root: rootVersion(source),
    parentId: source.parentVersionId,
    version,
  })

  await removeTempDir(runTempDirPath(recordId))

  return [
    {
      index: 0,
      kind: output.kind,
      file,
      role: 'primary',
      width,
      height,
      durationSec,
      epUsed: output.epUsed,
    },
  ]
}
