import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { UpaiJob } from '@/core/protocol/upai'
import type { ToolRecordOutput } from '@/core/schemas/tool-record'
import type { ToolRole } from '@/core/tools/tool-types'

import { copyAtomic } from '../fs/export-files'
import { STORAGE_TMP_DIR } from '../paths'

function kindOf(job: UpaiJob): MediaKind {
  if (isOneOf(MEDIA_KINDS, job.kind)) {
    return job.kind
  }

  return 'image'
}

/**
 * Tool outputs from one finished remote job.
 */
export function outputsOf(job: UpaiJob, role: ToolRole): ToolRecordOutput[] {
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
