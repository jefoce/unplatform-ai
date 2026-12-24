import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { InstalledFile, MlxInstalledModel, MlxModelView } from '@/core/mlx/installed-model'

import { commitFile } from '../fs/atomic-file'
import { globalState } from '../global-state'
import { freeBytesOnDisk } from '../models/disk'
import { sizeOrNull } from '../models/store'
import { hashFile } from '../storage/hash'
import { createLimiter } from '../sync/limiter'
import { modelFilePath, modelFilesDir, patchInstalledModel } from './installed-models'
import { copyFromHubCache, transferFile } from './model-transfer'
import { stayAwake } from './stay-awake'
import { withRetries } from './transfer-retry'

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
    loraPath: loraPathOf(model),
    isUnverified: model.isUnverified,
    state: record?.state ?? idleState,
    bytesDone,
    bytesTotal,
    error: record?.error ?? null,
  }
}

function loraPathOf(model: MlxInstalledModel): string | null {
  if (isNil(model.lora)) {
    return null
  }

  return model.files[0]?.path ?? null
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
      const allowSleep = stayAwake()

      await downloadModel(model, controller.signal).finally(allowSleep)
      await patchInstalledModel(model.id, { installedAt: new Date().toISOString() })
      downloads.delete(model.id)
      onInstalled()
    })
    .catch((error: unknown) => {
      if (controller.signal.aborted) {
        forget(model.id, record)

        return
      }

      record.state = 'failed'
      record.error = messageOf(error, 'Download failed')
      console.error('[mlx] download failed', model.repoId, record.error)
    })
}

/** Leaves a newer download of the same model alone. */
function forget(id: string, record: DownloadRecord): void {
  if (downloads.get(id) === record) {
    downloads.delete(id)
  }
}

/** Keeps what is on disk, so a later start resumes. */
export async function stopModelDownload(id: string): Promise<void> {
  const record = downloads.get(id)

  if (isNil(record)) {
    return
  }

  const isWaiting = record.state === 'queued'

  record.controller.abort()
  forget(id, record)

  // A waiting one ends only when its turn comes, which can be an hour away.
  if (!isWaiting) {
    await record.task
  }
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

  if (await isWhole(file, target)) {
    return
  }

  const part = `${target}.part`

  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })

  if (!(await copyFromHubCache({ model, file, part }))) {
    await withRetries({
      attempt: () => {
        return transferFile({ model, file, part, signal })
      },
      bytesDone: async () => {
        return (await sizeOrNull(part)) ?? 0
      },
      signal,
    })
  }

  await verify(file, part)
  await commitFile({ temp: part, target })
}

/** Also reads a file that was there before, because somebody may have put it there. */
async function isWhole(file: InstalledFile, target: string): Promise<boolean> {
  if ((await sizeOrNull(target)) !== file.bytes) {
    return false
  }

  if (isNil(file.sha256)) {
    return true
  }

  const digest = await hashFile(target)

  if (digest.sha256Hex === file.sha256) {
    return true
  }

  // Its space is needed for the good one.
  await fs.unlink(target)

  return false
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
