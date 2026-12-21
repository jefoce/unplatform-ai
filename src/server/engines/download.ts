import 'server-only'

import { isNil } from 'lodash-es'

import type { EnginePack } from '@/core/engines/engine-pack'
import type { EnginePackView } from '@/core/engines/engine-types'
import { messageOf } from '@/core/errors'
import type { ModelErrorKind } from '@/core/models/model-types'

import { HttpError } from '../errors'
import { removeTreeIn } from '../fs/remove-tree'
import { globalState } from '../global-state'
import { ModelError } from '../models/errors'
import { sizeOrNull, unlinkIfPresent } from '../models/store'
import { openDownload, writeBody } from '../models/transfer'
import { ENGINES_DIR } from '../paths'
import { createLimiter } from '../sync/limiter'
import { invalidateCudaProbeCache } from './cuda-probe'
import { removeCudaRuntime } from './cuda-runtime'
import { EnginePackError } from './errors'
import { installEnginePack } from './install'
import {
  deleteEnginePackFiles,
  ensureEnginesDir,
  ensurePackCacheDir,
  isEnginePackInstalled,
  packCacheDir,
  packPartPath,
} from './packs'
import {
  clearEnginePackDownloadState,
  clearEnginePackRecords,
  getEnginePackView,
  isEnginePackDownloading,
  setEnginePackRecord,
} from './status'

interface EnginePackDownloadDeps {
  fetch: typeof fetch
}

const running = globalState('enginePackDownloadsRunning', () => {
  return new Map<string, Promise<void>>()
})

const controllers = globalState('enginePackDownloadsControllers', () => {
  return new Map<string, AbortController>()
})

const cancelled = globalState('enginePackDownloadsCancelled', () => {
  return new Set<string>()
})

const deps = globalState<EnginePackDownloadDeps>('enginePackDownloadDeps', () => {
  return {
    fetch: (input, init) => {
      return fetch(input, init)
    },
  }
})

const limiter = createLimiter('enginePackDownload', 1)

/**
 * Replaces fetch for tests. Production keeps the global fetch.
 */
export function configureEnginePackDownload(patch: Partial<EnginePackDownloadDeps>): void {
  Object.assign(deps, patch)
}

export function resetEnginePackState(): void {
  for (const controller of controllers.values()) {
    controller.abort()
  }

  clearEnginePackRecords()
  running.clear()
  controllers.clear()
  cancelled.clear()

  deps.fetch = (input, init) => {
    return fetch(input, init)
  }

  invalidateCudaProbeCache()
}

export async function cancelEnginePackDownload(id: string): Promise<void> {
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
export async function queueEnginePackDownload(pack: EnginePack): Promise<EnginePackView> {
  if (isEnginePackDownloading(pack.id)) {
    throw new HttpError(409, 'Engine pack is downloading')
  }

  const current = await getEnginePackView(pack)

  if (current.state === 'installed') {
    return current
  }

  setEnginePackRecord(pack.id, { state: 'downloading', error: null, kind: null })

  void runEnginePackDownload(pack).catch(() => {
    // runEnginePackDownload stores the plain failure on the record
  })

  return getEnginePackView(pack)
}

export async function runEnginePackDownload(pack: EnginePack): Promise<void> {
  const existing = running.get(pack.id)

  if (!isNil(existing)) {
    return existing
  }

  const controller = new AbortController()

  const task = limiter.run(() => {
    return downloadAll({ pack, signal: controller.signal })
  })

  controllers.set(pack.id, controller)
  running.set(pack.id, task)

  try {
    await task
  } catch (error) {
    if (cancelled.has(pack.id)) {
      clearEnginePackDownloadState(pack.id)

      return
    }

    let kind: ModelErrorKind = 'file'

    if (error instanceof EnginePackError || error instanceof ModelError) {
      kind = error.kind
    }

    setEnginePackRecord(pack.id, {
      state: 'failed',
      error: messageOf(error, 'Engine pack download failed'),
      kind,
    })

    throw error
  } finally {
    running.delete(pack.id)
    controllers.delete(pack.id)
    cancelled.delete(pack.id)
  }
}

/**
 * Removes an installed pack and its runtime overlay. Refuses while a transfer runs.
 */
export async function removeEnginePack(pack: EnginePack): Promise<void> {
  if (isEnginePackDownloading(pack.id)) {
    throw new HttpError(409, 'Engine pack is downloading')
  }

  await deleteEnginePackFiles(pack)
  clearEnginePackDownloadState(pack.id)
  invalidateCudaProbeCache()
  await removeCudaRuntime()
}

interface DownloadAllParams {
  pack: EnginePack
  signal: AbortSignal
}

async function downloadAll(params: DownloadAllParams): Promise<void> {
  const { pack, signal } = params
  const id = pack.id

  if (cancelled.has(id)) {
    clearEnginePackDownloadState(id)

    return
  }

  if (await isEnginePackInstalled(pack)) {
    clearEnginePackDownloadState(id)

    return
  }

  await ensureEnginesDir()
  await ensurePackCacheDir(pack)
  setEnginePackRecord(id, { state: 'downloading', error: null, kind: null })

  const part = packPartPath(pack)
  const existing = (await sizeOrNull(part)) ?? 0
  let start = existing

  if (existing > pack.archiveBytes) {
    await unlinkIfPresent(part)
    start = 0
  }

  if (start === pack.archiveBytes) {
    await verifyAndInstall({ pack, part, signal })

    return
  }

  await transferArchive({ pack, part, start, signal })

  if (cancelled.has(id)) {
    throw new Error('Download cancelled')
  }

  await verifyAndInstall({ pack, part, signal })
}

interface TransferArchiveParams {
  pack: EnginePack
  part: string
  start: number
  signal: AbortSignal
}

async function transferArchive(params: TransferArchiveParams): Promise<void> {
  const { pack, part, start, signal } = params

  const response = await openDownload({
    url: pack.archiveUrl,
    existing: start,
    signal,
    fetcher: deps.fetch,
  })

  if (response.status === 416) {
    await response.body?.cancel()
    await unlinkIfPresent(part)

    throw new EnginePackError('network', `Server rejected the resume for ${pack.id}`)
  }

  if (!response.ok) {
    await response.body?.cancel()

    throw new EnginePackError('network', `Download answered ${response.status} for ${pack.id}`)
  }

  let writeStart = 0

  if (response.status === 206) {
    writeStart = start
  }

  await writeBody({
    response,
    part,
    start: writeStart,
    bytes: pack.archiveBytes,
    label: `${pack.id} archive`,
  })
}

interface VerifyAndInstallParams {
  pack: EnginePack
  part: string
  signal: AbortSignal
}

async function verifyAndInstall(params: VerifyAndInstallParams): Promise<void> {
  const { pack, part, signal } = params

  setEnginePackRecord(pack.id, { state: 'verifying', error: null, kind: null })
  await installEnginePack({ pack, archivePath: part, signal })
  clearEnginePackDownloadState(pack.id)
  await removeTreeIn({ root: ENGINES_DIR, dir: packCacheDir(pack) }).catch(() => {})
  invalidateCudaProbeCache()
}
