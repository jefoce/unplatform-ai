import 'server-only'

import { isNil } from 'lodash-es'

import { type BuiltinModel, modelLicense } from '@/core/models/model-schema'
import {
  type ModelErrorKind,
  type ModelInstallState,
  type ModelInstallView,
  TOOL_ROLE_BY_MODEL_ROLE,
} from '@/core/models/model-types'

import { globalState } from '../global-state'
import {
  isModelInstalled,
  isModelOutdated,
  modelBytesOnDisk,
  modelPartBytes,
  totalModelBytes,
} from './store'

interface ModelDownloadRecord {
  state: ModelInstallState
  error: string | null
  kind: ModelErrorKind | null
}

const downloads = globalState('modelDownloads', () => {
  return new Map<string, ModelDownloadRecord>()
})

export function setDownloadRecord(id: string, record: ModelDownloadRecord): void {
  downloads.set(id, record)
}

export function clearDownloadRecord(id: string): void {
  downloads.delete(id)
}

export function clearDownloadRecords(): void {
  downloads.clear()
}

interface StateOfParams {
  record: ModelDownloadRecord | undefined
  isInstalled: boolean
  isOutdated: boolean
}

function stateOf(params: StateOfParams): ModelInstallState {
  const { record, isInstalled, isOutdated } = params

  if (!isNil(record)) {
    return record.state
  }

  if (isInstalled) {
    return 'installed'
  }

  if (isOutdated) {
    return 'outdated'
  }

  return 'absent'
}

async function diskBytesOf(model: BuiltinModel, isActive: boolean): Promise<number> {
  if (isActive) {
    return modelPartBytes(model)
  }

  return modelBytesOnDisk(model)
}

export async function getModelView(model: BuiltinModel): Promise<ModelInstallView> {
  const record = downloads.get(model.id)

  const isActive =
    !isNil(record) && (record.state === 'downloading' || record.state === 'verifying')

  const [bytesOnDisk, isInstalled, isOutdated] = await Promise.all([
    diskBytesOf(model, isActive),
    isModelInstalled(model),
    isModelOutdated(model),
  ])

  const state = stateOf({ record, isInstalled, isOutdated })

  return {
    id: model.id,
    toolRole: TOOL_ROLE_BY_MODEL_ROLE[model.role],
    title: model.name,
    tier: model.tier ?? null,
    floor: model.minFreeMemoryMb,
    license: modelLicense(model.license, model.licenseUrl),
    licenseNotice: model.licenseNotice ?? null,
    state,
    bytesOnDisk,
    totalBytes: totalModelBytes(model),
    error: record?.error ?? null,
    errorKind: record?.kind ?? null,
  }
}

export async function listModelViews(models: readonly BuiltinModel[]): Promise<ModelInstallView[]> {
  return Promise.all(
    models.map((model) => {
      return getModelView(model)
    }),
  )
}

export function isModelDownloading(id: string): boolean {
  const state = downloads.get(id)?.state

  return state === 'downloading' || state === 'verifying'
}

export function clearModelDownloadState(id: string): void {
  downloads.delete(id)
}
