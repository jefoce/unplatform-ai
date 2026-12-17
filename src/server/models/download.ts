import 'server-only'

import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { isNonEmptyString } from '@/core/guards'
import type { BuiltinModel } from '@/core/models/model-schema'
import type { ModelErrorKind, ModelInstallView } from '@/core/models/model-types'

import { globalState } from '../global-state'
import { createLimiter } from '../sync/limiter'
import { assertFreeSpace, freeBytesOnDisk } from './disk'
import { ModelError } from './errors'
import { installModel } from './install'
import {
  clearDownloadRecord,
  clearDownloadRecords,
  getModelView,
  isModelDownloading,
  setDownloadRecord,
} from './status'
import {
  ensureModelsDir,
  isModelInstalled,
  modelDir,
  modelPartPath,
  modelsRoot,
  sizeOrNull,
  unlinkIfPresent,
  writeInstalledMarker,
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

  await ensureModelsDir()
  await assertFreeSpace({ model, dir: modelsRoot(), freeBytes: deps.freeBytes })
  setDownloadRecord(model.id, { state: 'downloading', error: null, kind: null })

  const mockMode = e2eModelDownloadMode()

  if (!isNil(mockMode)) {
    await mockModelDownload({ model, mode: mockMode, signal })

    return
  }

  const part = modelPartPath(model)
  const existing = (await sizeOrNull(part)) ?? 0
  let start = existing

  if (existing > model.archiveBytes) {
    await unlinkIfPresent(part)
    start = 0
  }

  if (start === model.archiveBytes) {
    await verifyAndInstall({ model, part, signal })

    return
  }

  await transferArchive({ model, part, start, signal })

  if (cancelled.has(model.id)) {
    throw new Error('Download cancelled')
  }

  await verifyAndInstall({ model, part, signal })
}

function e2eModelDownloadMode(): string | null {
  if (process.env.E2E !== '1') {
    return null
  }

  const value = process.env.E2E_MODEL_DOWNLOAD?.trim()

  if (!isNonEmptyString(value)) {
    return null
  }

  return value
}

interface MockModelDownloadParams {
  model: BuiltinModel
  mode: string
  signal: AbortSignal
}

async function mockModelDownload(params: MockModelDownloadParams): Promise<void> {
  const { model, mode, signal } = params

  await new Promise((resolve) => {
    setTimeout(resolve, 150)
  })

  if (signal.aborted) {
    throw new Error('Download cancelled')
  }

  if (mode === 'fail') {
    throw new ModelError('network', `Mock download failed for ${model.id}`)
  }

  setDownloadRecord(model.id, { state: 'verifying', error: null, kind: null })

  const dir = modelDir(model)

  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  await writeInstalledMarker({ model, dir })
  clearDownloadRecord(model.id)
}

interface TransferArchiveParams {
  model: BuiltinModel
  part: string
  start: number
  signal: AbortSignal
}

async function transferArchive(params: TransferArchiveParams): Promise<void> {
  const { model, part, start, signal } = params

  const response = await openDownload({
    url: model.archiveUrl,
    existing: start,
    signal,
    fetcher: deps.fetch,
  })

  if (response.status === 416) {
    await response.body?.cancel()
    await unlinkIfPresent(part)

    throw new ModelError('network', `Server rejected the resume for ${model.id}`)
  }

  if (!response.ok) {
    await response.body?.cancel()

    throw new ModelError('network', `Download answered ${response.status} for ${model.id}`)
  }

  const writeStart = response.status === 206 ? start : 0

  await writeBody({
    response,
    part,
    start: writeStart,
    bytes: model.archiveBytes,
    label: `${model.id} archive`,
  })
}

interface VerifyAndInstallParams {
  model: BuiltinModel
  part: string
  signal: AbortSignal
}

async function verifyAndInstall(params: VerifyAndInstallParams): Promise<void> {
  const { model, part, signal } = params

  setDownloadRecord(model.id, { state: 'verifying', error: null, kind: null })
  await installModel({ model, archivePath: part, signal })
  clearDownloadRecord(model.id)
}
