import 'server-only'

import { constants, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'

import { isNil } from 'lodash-es'

import type { InstalledFile, MlxInstalledModel } from '@/core/mlx/installed-model'

import { limitBytes } from '../models/limit-bytes'
import { sizeOrNull } from '../models/store'
import { downloadError, openModelFile } from './model-file'
import { RefusedDownloadError } from './transfer-retry'

interface PartParams {
  model: MlxInstalledModel
  file: InstalledFile
  part: string
}

/**
 * Other tools keep Hugging Face files by hash in a shared cache.
 * A copy on the same disk shares its blocks, so it takes no extra space.
 */
export async function copyFromHubCache(params: PartParams): Promise<boolean> {
  const { model, file, part } = params

  if (isNil(file.sha256)) {
    return false
  }

  const repoDir = `models--${model.repoId.replace('/', '--')}`
  const blob = path.join(os.homedir(), '.cache/huggingface/hub', repoDir, 'blobs', file.sha256)

  if ((await sizeOrNull(blob)) !== file.bytes) {
    return false
  }

  await fs.rm(part, { force: true })
  await fs.copyFile(blob, part, constants.COPYFILE_FICLONE)
  // The cache is read-only, and so is a copy of it.
  await fs.chmod(part, 0o600)

  return true
}

interface TransferParams extends PartParams {
  signal: AbortSignal
}

/** One try, from where the last one stopped. */
export async function transferFile(params: TransferParams): Promise<void> {
  const { model, file, part, signal } = params
  const existing = (await sizeOrNull(part)) ?? 0

  if (existing === file.bytes) {
    return
  }

  const start = existing < file.bytes ? existing : 0
  const ref = { repoId: model.repoId, revision: model.revision, path: file.path }
  const response = await openModelFile({ ...ref, start, signal })

  if (!response.ok || isNil(response.body)) {
    await response.body?.cancel()

    throw refusalOf(model.repoId, response.status)
  }

  await writePart({ file, part, signal, response, start })
}

interface WritePartParams extends Omit<TransferParams, 'model'> {
  response: Response
  start: number
}

async function writePart(params: WritePartParams): Promise<void> {
  const { file, part, signal, response, start } = params

  if (!startsAt(response, start)) {
    await response.body?.cancel()

    throw new Error('The site sent another part of the file')
  }

  // A server that ignores the range sends the file from the start.
  const isResumed = start > 0 && response.status === 206
  const flags = isResumed ? 'a' : 'w'
  const written = isResumed ? start : 0

  await pipeline(
    Readable.fromWeb(response.body as unknown as ReadableStream),
    limitBytes(file.bytes - written, tooLarge),
    createWriteStream(part, { flags, mode: 0o600 }),
    { signal },
  )

  await assertWhole(file, part)
}

function tooLarge(): Error {
  return new RefusedDownloadError('The site sent more than the file should have.')
}

/** Appending a part from elsewhere would spoil the file, and only its hash would show it. */
function startsAt(response: Response, start: number): boolean {
  const range = response.headers.get('content-range') ?? ''

  return response.status !== 206 || range.startsWith(`bytes ${start}-`)
}

/** A busy site gets better by itself. Anything else needs the user. */
function refusalOf(repoId: string, status: number): Error {
  const text = downloadError(repoId, status)

  if (status >= 500 || status === 429) {
    return new Error(text)
  }

  return new RefusedDownloadError(text)
}

/** Some servers close a long answer early without an error. */
async function assertWhole(file: InstalledFile, part: string): Promise<void> {
  const size = (await sizeOrNull(part)) ?? 0

  if (size < file.bytes) {
    throw new Error('The connection ended early')
  }
}
