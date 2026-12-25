import 'server-only'

import { compact, isNil, uniqBy } from 'lodash-es'

import type { MlxEditBody, MlxPresetsBody } from '@/core/api/mlx'
import type { MlxInstalledModel, MlxStatusResponse } from '@/core/mlx/installed-model'
import { modelPresetOf } from '@/core/mlx/model-options'
import { settingsIssue } from '@/core/mlx/run-settings'
import { sizeIssue, userPresetIssue } from '@/core/mlx/user-preset'

import { HttpError } from '../errors'
import { writeMlxMemoryLimitGb } from '../settings/store'
import { runtimeOf } from './add-model'
import {
  hasOldMlxEngine,
  isMlxEngineInstalled,
  mlxEngineView,
  removeMlxEngine,
  startMlxEngineInstall,
} from './engine'
import {
  listInstalledModels,
  patchInstalledModel,
  removeInstalledModel,
  requireInstalledModel,
  spareBytesById,
} from './installed-models'
import { cancelAllMlxJobs, cancelMlxJobsOf, restoreMlxJobs } from './jobs'
import { forgetAcceptedMemory, memoryLimitBytes, memoryMaxBytes } from './memory-guard'
import { modelViewOf, startModelDownload, stopModelDownload } from './model-download'
import { handleInstalled, logSyncError, refreshPicker, syncEndpoint } from './picker-sync'
import { mlxSystemEndpoint } from './system-endpoint'
import { startMlxServer } from './upai-server'
import { stopMlxWorker, stopMlxWorkerOf } from './worker'

/** Runs at boot. Costs nothing for people without the engine, and replaces one of an older app. */
export async function startMlx(): Promise<void> {
  if (await hasOldMlxEngine()) {
    // The models are the user's, so an update of the app should not leave them without an engine.
    mlxSystemEndpoint.update = 'running'
    installMlxEngine()

    return
  }

  try {
    await startInstalledEngine()
  } finally {
    mlxSystemEndpoint.isStarting = false
    mlxSystemEndpoint.update = 'none'
  }
}

async function startInstalledEngine(): Promise<void> {
  if (!(await isMlxEngineInstalled())) {
    return
  }

  await restoreMlxJobs()
  await startMlxServer()
  await syncEndpoint()
}

export function stopMlx(): void {
  stopMlxWorker()
}

export async function mlxStatus(): Promise<MlxStatusResponse> {
  const [engine, models, spareBytes] = await Promise.all([
    mlxEngineView(),
    listInstalledModels(),
    spareBytesById(),
  ])

  return {
    engine,
    models: await Promise.all(models.map(modelViewOf)),
    spareBytes,
    memoryLimitBytes: memoryLimitBytes(),
    memoryMaxBytes: memoryMaxBytes(),
  }
}

/** Null goes back to all a Mac can give. The next run follows it. */
export async function setMlxMemoryLimit(gigabytes: number | null): Promise<MlxStatusResponse> {
  writeMlxMemoryLimitGb(gigabytes)
  forgetAcceptedMemory()

  return mlxStatus()
}

export function installMlxEngine(): void {
  // Only an update has clips that wait for it. A first install has none.
  const isUpdate = mlxSystemEndpoint.update !== 'none'

  startMlxEngineInstall({
    onInstalled: () => {
      void startMlx().catch(logSyncError)
    },
    onFailed: () => {
      if (isUpdate) {
        mlxSystemEndpoint.update = 'failed'
      }
    },
  })

  if (isUpdate) {
    mlxSystemEndpoint.update = 'running'
  }
}

export async function uninstallMlxEngine(): Promise<void> {
  mlxSystemEndpoint.isEnabled = false
  mlxSystemEndpoint.isStarting = false
  mlxSystemEndpoint.update = 'none'
  cancelAllMlxJobs()
  stopMlxWorker()
  await removeMlxEngine()
  refreshPicker()
}

export async function resumeMlxModel(id: string): Promise<MlxStatusResponse> {
  startModelDownload(await requireInstalledModel(id), handleInstalled)

  return mlxStatus()
}

export async function pauseMlxModel(id: string): Promise<MlxStatusResponse> {
  await stopModelDownload(id)

  return mlxStatus()
}

export async function editMlxModel(id: string, body: MlxEditBody): Promise<MlxStatusResponse> {
  const current = await requireInstalledModel(id)
  const { base, ...rest } = body
  const patch = { ...rest, ...targetOf(current, base) }
  const next = { ...current, ...patch }

  assertEditable(next)
  // A run in progress goes on. The next one loads the model again when it has to.
  await patchInstalledModel(id, patch)
  await syncEndpoint()

  return mlxStatus()
}

type RunTarget = Partial<Pick<MlxInstalledModel, 'base' | 'kind' | 'runtime'>>

function targetOf(model: MlxInstalledModel, base: string | undefined): RunTarget {
  if (isNil(base) || base === model.base) {
    return {}
  }

  if (!model.isUnverified) {
    throw new HttpError(400, 'The check already found out how this model runs')
  }

  return runtimeOf(base)
}

function assertEditable(model: MlxInstalledModel): void {
  const own = modelPresetOf(model.base)

  if (isNil(own)) {
    return
  }

  const issues = [
    settingsIssue(model.settings, own),
    ...model.resolutions.map((size) => {
      return sizeIssue(size, model.base)
    }),
  ]

  const [issue] = compact(issues)

  if (!isNil(issue)) {
    throw new HttpError(400, issue)
  }
}

/** Replaces the presets of one model. Images made with a removed one stay in History. */
export async function saveMlxPresets(id: string, body: MlxPresetsBody): Promise<MlxStatusResponse> {
  const model = await requireInstalledModel(id)

  for (const preset of body.presets) {
    const issue = userPresetIssue(preset, model.base)

    if (!isNil(issue)) {
      throw new HttpError(400, `${preset.name}: ${issue}`)
    }
  }

  if (uniqBy(body.presets, 'id').length !== body.presets.length) {
    throw new HttpError(400, 'Two presets have the same id')
  }

  await patchInstalledModel(id, { presets: body.presets })
  refreshPicker()

  return mlxStatus()
}

export async function deleteMlxModel(id: string): Promise<MlxStatusResponse> {
  await stopModelDownload(id)
  cancelMlxJobsOf(id)
  stopMlxWorkerOf(id)
  await removeInstalledModel(id)
  await syncEndpoint()

  return mlxStatus()
}
