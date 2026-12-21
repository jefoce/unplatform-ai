import 'server-only'

import { isNil } from 'lodash-es'

import { type EnginePack, enginePacksForPlatform } from '@/core/engines/engine-pack'
import type { EnginePackView } from '@/core/engines/engine-types'
import { modelLicense } from '@/core/models/model-schema'
import type { ModelErrorKind, ModelInstallState } from '@/core/models/model-types'

import { globalState } from '../global-state'
import { isEnginePackInstalled, packBytesOnDisk, packPartBytes } from './packs'

interface EngineDownloadRecord {
  state: ModelInstallState
  error: string | null
  kind: ModelErrorKind | null
}

const downloads = globalState('enginePackDownloads', () => {
  return new Map<string, EngineDownloadRecord>()
})

export function setEnginePackRecord(id: string, record: EngineDownloadRecord): void {
  downloads.set(id, record)
}

export function clearEnginePackRecord(id: string): void {
  downloads.delete(id)
}

export function clearEnginePackRecords(): void {
  downloads.clear()
}

export function isEnginePackDownloading(id: string): boolean {
  const state = downloads.get(id)?.state

  return state === 'downloading' || state === 'verifying'
}

export function clearEnginePackDownloadState(id: string): void {
  downloads.delete(id)
}

function viewState(
  record: EngineDownloadRecord | undefined,
  isInstalled: boolean,
): ModelInstallState {
  if (!isNil(record)) {
    return record.state
  }

  if (isInstalled) {
    return 'installed'
  }

  return 'absent'
}

async function viewBytesOnDisk(pack: EnginePack, state: ModelInstallState): Promise<number> {
  if (state === 'installed') {
    return packBytesOnDisk(pack)
  }

  return packPartBytes(pack)
}

export async function getEnginePackView(pack: EnginePack): Promise<EnginePackView> {
  const record = downloads.get(pack.id)
  let isInstalled = false

  if (isNil(record)) {
    isInstalled = await isEnginePackInstalled(pack)
  }

  const state = viewState(record, isInstalled)
  const bytesOnDisk = await viewBytesOnDisk(pack, state)

  return {
    id: pack.id,
    name: pack.name,
    version: pack.version,
    provider: pack.provider,
    platforms: [...pack.platforms],
    license: modelLicense(pack.license),
    state,
    bytesOnDisk,
    totalBytes: pack.archiveBytes,
    error: record?.error ?? null,
    errorKind: record?.kind ?? null,
    description: pack.description ?? null,
    docsUrl: pack.docsUrl ?? null,
  }
}

export async function listEnginePackViews(platformKey: string): Promise<EnginePackView[]> {
  return Promise.all(
    enginePacksForPlatform(platformKey).map((pack) => {
      return getEnginePackView(pack)
    }),
  )
}
