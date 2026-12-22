import 'server-only'

import { constants, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { InstalledFile, MlxInstalledModel, MlxModelView } from '@/core/mlx/installed-model'

import { commitFile } from '../fs/atomic-file'
import { globalState } from '../global-state'
import { freeBytesOnDisk } from '../models/disk'
import { sizeOrNull } from '../models/store'
import { hashFile } from '../storage/hash'
import { createLimiter } from '../sync/limiter'
import { openHubFile } from './hub'
import { modelFilePath, modelFilesDir, patchInstalledModel } from './installed-models'

const SPARE_BYTES = 5e9

interface DownloadRecord {
  state: 'queued' | 'downloading' | 'failed'
  error: string | null
  controller: AbortController
  task: Promise<void>
}

const downloads = globalState('mlxDownloads', () => {
  return new Map<string, DownloadRecord>()
})

const limiter = createLimiter('mlxDownload', 1)

export async function modelViewOf(model: MlxInstalledModel): Promise<MlxModelView> {
  const record = downloads.get(model.id)
  const isInstalled = !isNil(model.installedAt)
  const idleState = isInstalled ? 'installed' : 'paused'
  const bytesTotal = totalBytes(model)
  let bytesDone = bytesTotal

  if (!isInstalled) {
    bytesDone = await bytesOnDisk(model)
  }

  return {
    id: model.id,
    repoId: model.repoId,
    name: model.name,
    icon: model.icon,
    kind: model.kind,
    base: model.base,
    presets: model.presets,
    resolutions: model.resolutions,
    settings: model.settings,
    loadBits: model.loadBits,
    lora: model.lora,
    isUnverified: model.isUnverified,
    state: record?.state ?? idleState,
    bytesDone,
    bytesTotal,
    error: record?.error ?? null,
  }
}

/** Starts or resumes, and returns before the first byte. */
export function startModelDownload(model: MlxInstalledModel, onInstalled: () => void): void {
  const current = downloads.get(model.id)

  if (!isNil(model.installedAt) || (!isNil(current) && current.state !== 'failed')) {
    return
  }

  const controller = new AbortController()

  const record: DownloadRecord = {
    state: 'queued',
    error: null,
    controller,
    task: Promise.resolve(),
  }

  downloads.set(model.id, record)

  record.task = limiter
    .run(async () => {
      controller.signal.throwIfAborted()
      record.state = 'downloading'
      await downloadModel(model, controller.signal)
      await patchInstalledModel(model.id, { installedAt: new Date().toISOString() })
      downloads.delete(model.id)
      onInstalled()
    })
    .catch((error: unknown) => {
      if (controller.signal.aborted) {
        downloads.delete(model.id)

        return
      }

      record.state = 'failed'
      record.error = messageOf(error, 'Download failed')
      console.error('[mlx] download failed', model.repoId, record.error)
    })
}

/** Keeps what is on disk, so a later start resumes. */
export async function stopModelDownload(id: string): Promise<void> {
  const record = downloads.get(id)

  record?.controller.abort()
  await record?.task
  downloads.delete(id)
}

async function downloadModel(model: MlxInstalledModel, signal: AbortSignal): Promise<void> {
  const missing = totalBytes(model) - (await bytesOnDisk(model))
  const free = await freeBytesOnDisk(modelFilesDir(model.id))

  if (free < missing + SPARE_BYTES) {
    throw new Error(
      `Not enough disk space. Needs ${gb(missing + SPARE_BYTES)} GB, ${gb(free)} GB free.`,
    )
  }

  for (const file of model.files) {
    signal.throwIfAborted()
    await fetchFile({ model, file, signal })
  }
}

interface FetchFileParams {
  model: MlxInstalledModel
  file: InstalledFile
  signal: AbortSignal
}

async function fetchFile(params: FetchFileParams): Promise<void> {
  const { model, file, signal } = params
  const target = modelFilePath(model.id, file.path)

  if ((await sizeOrNull(target)) === file.bytes) {
    return
  }

  const part = `${target}.part`

  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })

  if (!(await copyFromHubCache({ model, file, part }))) {
    await transfer({ ...params, part, signal })
  }

  await verify(file, part)
  await commitFile({ temp: part, target })
}

interface PartParams {
  model: MlxInstalledModel
  file: InstalledFile
  part: string
}

/**
 * Other tools keep Hugging Face files by hash in a shared cache.
 * A copy on the same disk shares its blocks, so it takes no extra space.
 */
async function copyFromHubCache(params: PartParams): Promise<boolean> {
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

async function transfer(params: TransferParams): Promise<void> {
  const { model, file, part, signal } = params
  const existing = (await sizeOrNull(part)) ?? 0

  if (existing === file.bytes) {
    return
  }

  const start = existing < file.bytes ? existing : 0
  const ref = { repoId: model.repoId, revision: model.revision, path: file.path }
  const response = await openHubFile({ ...ref, start, signal })

  if (!response.ok || isNil(response.body)) {
    await response.body?.cancel()

    throw new Error(downloadError(response.status))
  }

  // A server that ignores the range sends the file from the start.
  const isResumed = start > 0 && response.status === 206
  const flags = isResumed ? 'a' : 'w'

  await pipeline(
    Readable.fromWeb(response.body as unknown as ReadableStream),
    createWriteStream(part, { flags, mode: 0o600 }),
    { signal },
  )
}

function downloadError(status: number): string {
  if (status === 401 || status === 403) {
    return 'Hugging Face refused the download. Accept the terms on the repo page and check your token.'
  }

  return `Hugging Face answered with status ${status}`
}

async function verify(file: InstalledFile, part: string): Promise<void> {
  const size = await sizeOrNull(part)

  if (size !== file.bytes) {
    throw new Error(`${file.path} is incomplete. Resume the download.`)
  }

  // Only large files have a published sha256. The pinned commit covers the small ones.
  if (isNil(file.sha256)) {
    return
  }

  const digest = await hashFile(part)

  if (digest.sha256Hex !== file.sha256) {
    await fs.unlink(part)

    throw new Error(`${file.path} is damaged. Download it again.`)
  }
}

function totalBytes(model: MlxInstalledModel): number {
  return model.files.reduce((total, file) => {
    return total + file.bytes
  }, 0)
}

async function bytesOnDisk(model: MlxInstalledModel): Promise<number> {
  const sizes = await Promise.all(
    model.files.map(async (file) => {
      const target = modelFilePath(model.id, file.path)

      return (await sizeOrNull(target)) ?? (await sizeOrNull(`${target}.part`)) ?? 0
    }),
  )

  return sizes.reduce((total, size) => {
    return total + size
  }, 0)
}

function gb(bytes: number): number {
  return Math.ceil(bytes / 1e9)
}
