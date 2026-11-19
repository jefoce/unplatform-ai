import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { BuiltinModel, ModelFile } from '@/core/models/model-schema'
import type { ModelErrorKind, ModelInstallView } from '@/core/models/model-types'

import { commitFile } from '../fs/atomic-file'
import { globalState } from '../global-state'
import { hashFile } from '../storage/hash'
import { createLimiter } from '../sync/limiter'
import { assertFreeSpace, freeBytesOnDisk } from './disk'
import { ModelError } from './errors'
import {
  clearDownloadRecord,
  clearDownloadRecords,
  getModelView,
  isModelDownloading,
  setDownloadRecord,
} from './status'
import {
  ensureModelRevisionDir,
  isModelInstalled,
  modelFilePath,
  partFilePath,
  sizeOrNull,
  unlinkIfPresent,
} from './store'
import { openDownload, writeBody } from './transfer'

interface ModelDownloadDeps {
  fetch: typeof fetch
  freeBytes: (dir: string) => Promise<number>
}

const running = globalState('modelDownloadsRunning', () => {
  return new Map<string, Promise<void>>()
})

const controllers = globalState('modelDownloadControllers', () => {
  return new Map<string, AbortController>()
})

const cancelled = globalState('modelDownloadCancelled', () => {
  return new Set<string>()
})

const deps = globalState<ModelDownloadDeps>('modelDownloadDeps', () => {
  return {
    fetch: (input, init) => {
      return fetch(input, init)
    },
    freeBytes: freeBytesOnDisk,
  }
})

const limiter = createLimiter('modelDownload', 1)

/**
 * Replaces fetch or the disk probe.
 * Tests use it, production keeps the defaults.
 */
export function configureModelDownload(patch: Partial<ModelDownloadDeps>): void {
  Object.assign(deps, patch)
}

export function resetModelDownloadState(): void {
  for (const controller of controllers.values()) {
    controller.abort()
  }

  clearDownloadRecords()
  running.clear()
  controllers.clear()
  cancelled.clear()

  deps.fetch = (input, init) => {
    return fetch(input, init)
  }

  deps.freeBytes = freeBytesOnDisk
}

/**
 * Stops the active transfer and keeps the part file for a resume.
 */
export async function cancelModelDownload(id: string): Promise<void> {
  const task = running.get(id)

  if (isNil(task)) {
    return
  }

  cancelled.add(id)
  controllers.get(id)?.abort()

  await task.catch(() => {})
}

/**
 * Starts the download and returns before the first byte lands.
 */
export async function queueModelDownload(model: BuiltinModel): Promise<ModelInstallView> {
  const current = await getModelView(model)

  if (current.state === 'installed' || isModelDownloading(model.id)) {
    return current
  }

  setDownloadRecord(model.id, { state: 'downloading', error: null, kind: null })

  void runModelDownload(model).catch(() => {
    // runModelDownload stores the plain failure on the record
  })

  return getModelView(model)
}

export async function runModelDownload(model: BuiltinModel): Promise<void> {
  const existing = running.get(model.id)

  if (!isNil(existing)) {
    return existing
  }

  const controller = new AbortController()

  const task = limiter.run(() => {
    return downloadAll({ model, signal: controller.signal })
  })

  controllers.set(model.id, controller)
  running.set(model.id, task)

  try {
    await task
  } catch (error) {
    if (cancelled.has(model.id)) {
      clearDownloadRecord(model.id)

      return
    }

    let kind: ModelErrorKind = 'file'

    if (error instanceof ModelError) {
      kind = error.kind
    }

    setDownloadRecord(model.id, {
      state: 'failed',
      error: messageOf(error, 'Model download failed'),
      kind,
    })

    throw error
  } finally {
    running.delete(model.id)
    controllers.delete(model.id)
    cancelled.delete(model.id)
  }
}

interface DownloadAllParams {
  model: BuiltinModel
  signal: AbortSignal
}

async function downloadAll(params: DownloadAllParams): Promise<void> {
  const { model, signal } = params

  if (cancelled.has(model.id)) {
    clearDownloadRecord(model.id)

    return
  }

  if (await isModelInstalled(model)) {
    clearDownloadRecord(model.id)

    return
  }

  const revisionDir = await ensureModelRevisionDir(model)

  await assertFreeSpace({ model, dir: revisionDir, freeBytes: deps.freeBytes })
  setDownloadRecord(model.id, { state: 'downloading', error: null, kind: null })

  for (const file of model.files) {
    await downloadOne({ model, file, signal })
  }

  clearDownloadRecord(model.id)
}

interface DownloadOneParams {
  model: BuiltinModel
  file: ModelFile
  signal: AbortSignal
}

async function downloadOne(params: DownloadOneParams): Promise<void> {
  const { model, file, signal } = params
  const target = modelFilePath({ model, file })
  const part = partFilePath(target)

  if ((await sizeOrNull(target)) === file.bytes) {
    return
  }

  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })

  const existing = (await sizeOrNull(part)) ?? 0

  const response = await openDownload({
    url: file.url,
    existing,
    signal,
    fetcher: deps.fetch,
  })

  if (response.status === 416) {
    await response.body?.cancel()
    await verifyDownloaded({ model, file, part })

    return
  }

  if (!response.ok) {
    await response.body?.cancel()

    throw new ModelError('network', `Download answered ${response.status} for ${file.path}`)
  }

  const start = response.status === 206 ? existing : 0

  await writeBody({ response, part, start, file })
  await verifyDownloaded({ model, file, part })
}

interface VerifyDownloadedParams {
  model: BuiltinModel
  file: ModelFile
  part: string
}

async function verifyDownloaded(params: VerifyDownloadedParams): Promise<void> {
  const { model, file, part } = params
  const size = await sizeOrNull(part)

  if (size !== file.bytes) {
    throw new ModelError(
      'network',
      `Incomplete download for ${file.path} (${size ?? 0} of ${file.bytes} bytes)`,
    )
  }

  setDownloadRecord(model.id, { state: 'verifying', error: null, kind: null })

  const digest = await hashFile(part)

  if (digest.sha256Hex !== file.sha256) {
    await unlinkIfPresent(part)

    throw new ModelError('checksum', `Checksum mismatch for ${file.path}`)
  }

  if (cancelled.has(model.id)) {
    throw new Error('Download cancelled')
  }

  const target = modelFilePath({ model, file })

  await commitFile({ temp: part, target })
  setDownloadRecord(model.id, { state: 'downloading', error: null, kind: null })
}
