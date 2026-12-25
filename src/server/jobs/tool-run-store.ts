import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { TOOL_OUTPUT_MIN_BYTES } from '@/core/constants'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'
import type { BytesToolOutput, ToolOutput } from '@/core/tools/tool-output'
import { isVideoToolRole } from '@/core/tools/tool-types'

import { appendEditVersion } from '../edits/append-version'
import { writeFileAtomic } from '../fs/atomic-file'
import {
  editMaskFileName,
  editRecordDir,
  editVersionFileName,
  editVersionRef,
} from '../fs/edit-files'
import { copyAtomic } from '../fs/export-files'
import { removeTempDir } from '../fs/temp-dir'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { saveVersionGrade } from '../repos/grades'
import { withLock } from '../sync/lock'
import { toolRunId } from '../tools/common'
import { resolveToolSource, rootVersion, type SourceImage } from '../tools/source'
import { runTempDirPath, writeRunTempFile } from '../tools/tool-run-outputs'
import { probeVideo } from '../tools/video/frames'
import type { SourceVideo } from '../tools/video/source'
import { toolOutputRef } from './tool-output-files'
import { assertImageBytes, isBytesOutput, writeMaskBytes } from './tool-run-bytes'
import { dropUnusedGrade } from './tool-run-grade'
import { existingRunOutput } from './tool-run-version'

function isSourceVideo(source: SourceImage | SourceVideo): source is SourceVideo {
  return 'durationSec' in source
}

interface CopyMasksParams {
  recordId: string
  versionId: string
  dir: string
  masks: string[] | undefined
}

async function copyMasks(params: CopyMasksParams): Promise<string[] | undefined> {
  const { recordId, versionId, dir, masks } = params

  if (isNil(masks) || isEmpty(masks)) {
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
  outputs: ToolOutput[]
  signal: AbortSignal
}

/**
 * Upload sources have no stack to append to. Keep the temp file so the
 * new item builder can copy it as the result version.
 */
async function storeUploadOutput(
  record: ToolRecord,
  output: ToolOutput,
): Promise<ToolRecordOutput> {
  let file: string

  if (isBytesOutput(output)) {
    file = await writeRunTempFile({
      recordId: toolRunId(record),
      ext: output.ext,
      data: Buffer.from(output.data),
    })
  } else {
    file = output.file
  }

  return {
    index: 0,
    kind: output.kind,
    file: toolOutputRef(file),
    role: 'primary',
    width: output.width,
    height: output.height,
    durationSec: output.durationSec,
    hasAlpha: output.hasAlpha,
    epUsed: output.epUsed,
  }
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

async function checkBytesOutput(output: BytesToolOutput): Promise<ToolOutput> {
  if (output.data.byteLength < TOOL_OUTPUT_MIN_BYTES[output.kind]) {
    throw new Error('The tool produced an empty file')
  }

  await assertImageBytes(output)

  return output
}

/**
 * Rejects an empty or broken tool result before it becomes a version.
 * Video size comes from the encoded file, never the source.
 */
export async function checkRunOutput(output: ToolOutput): Promise<ToolOutput> {
  if (isBytesOutput(output)) {
    return checkBytesOutput(output)
  }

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

    // Header-only metadata on the bounded queue, never a decode of the pixels.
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

interface SaveRecordOutputParams {
  recordId: string
  versionId: string
  dir: string
  output: ToolOutput
}

interface SavedRecordOutput {
  name: string
  file: string
  masks: string[] | undefined
}

/**
 * Writes the result into its final place. Bytes go through commitFile,
 * a file result is copied, so a normal image run writes no temp file.
 */
async function saveRecordOutput(params: SaveRecordOutputParams): Promise<SavedRecordOutput> {
  const { recordId, versionId, dir, output } = params

  if (isBytesOutput(output)) {
    const name = editVersionFileName({ versionId, ext: output.ext })
    const file = path.join(dir, name)

    await writeFileAtomic(file, Buffer.from(output.data))

    const masks = await writeMaskBytes({ recordId, versionId, dir, mask: output.maskData })

    return { name, file, masks }
  }

  const name = editVersionFileName({ versionId, ext: path.extname(output.file) })
  const file = path.join(dir, name)

  await copyAtomic(output.file, file)

  const masks = await copyMasks({ recordId, versionId, dir, masks: output.masks })

  return { name, file, masks }
}

function runDurationSec(output: ToolOutput, source: SourceImage | SourceVideo): number | undefined {
  if (!isNil(output.durationSec)) {
    return output.durationSec
  }

  if (isSourceVideo(source)) {
    return source.durationSec
  }

  return undefined
}

/**
 * Stores the result of one run as one edit version.
 * One write per run at a time, so a second one finds the version of the first.
 */
export function writeRunOutputs(params: WriteRunOutputsParams): Promise<ToolRecordOutput[]> {
  return withLock(`run-output:${params.record.id}`, () => {
    return writeOutputs(params)
  })
}

async function writeOutputs(params: WriteRunOutputsParams): Promise<ToolRecordOutput[]> {
  const { record, outputs, signal } = params
  const raw = outputs[0]

  if (isNil(raw)) {
    return []
  }

  signal.throwIfAborted()

  const existing = await existingRunOutput(record)

  if (!isNil(existing)) {
    return existing
  }

  const output = await checkRunOutput(raw)

  if (!isRecordSource(record.source)) {
    return [await storeUploadOutput(record, output)]
  }

  const recordId = toolRunId(record)
  const source = await runSource({ record, fromVersionId: record.fromVersionId ?? null })

  const versionId = randomUUID()
  const dir = editRecordDir(recordId)

  await fs.mkdir(dir, { recursive: true })

  const { name, file, masks } = await saveRecordOutput({ recordId, versionId, dir, output })

  const width = output.width ?? source.width
  const height = output.height ?? source.height
  const durationSec = runDurationSec(output, source)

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

  signal.throwIfAborted()
  await saveVersionGrade(versionId, record.grade)

  try {
    await appendEditVersion({
      recordId,
      root: rootVersion(source),
      parentId: source.parentVersionId,
      version,
      signal,
    })
  } catch (error) {
    await dropUnusedGrade({ record, recordId, versionId })

    throw error
  }

  await removeTempDir(runTempDirPath(recordId))

  return [
    {
      index: 0,
      kind: output.kind,
      file: toolOutputRef(file),
      role: 'primary',
      width,
      height,
      durationSec,
      epUsed: output.epUsed,
    },
  ]
}
