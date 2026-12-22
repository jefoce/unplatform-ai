import 'server-only'

import { isNil, uniqBy } from 'lodash-es'

import type { MlxAddBody, MlxEditBody, MlxPresetsBody } from '@/core/api/mlx'
import type { MlxRepoCheck, MlxRepoMatch } from '@/core/mlx/check-types'
import type { MlxInstalledModel, MlxStatusResponse } from '@/core/mlx/installed-model'
import { parseRepoLink } from '@/core/mlx/repo-link'
import { userPresetIssue } from '@/core/mlx/user-preset'

import { clearModelCatalog } from '../catalog/model-catalog'
import { HttpError } from '../errors'
import { probeEnabledEndpoints } from '../health/endpoint-probe'
import { resetCustomProviders } from '../providers/registry'
import { checkMlxLink } from './check-link'
import {
  isMlxEngineInstalled,
  mlxEngineView,
  removeMlxEngine,
  startMlxEngineInstall,
} from './engine'
import {
  createInstalledModel,
  listInstalledModels,
  patchInstalledModel,
  removeInstalledModel,
  requireInstalledModel,
} from './installed-models'
import { cancelMlxJobsOf, resetMlxWorkDir } from './jobs'
import { memoryLimitBytes } from './memory-guard'
import { modelViewOf, startModelDownload, stopModelDownload } from './model-download'
import { mlxSystemEndpoint } from './system-endpoint'
import { startMlxServer } from './upai-server'
import { stopMlxWorker, stopMlxWorkerOf } from './worker'

const ID_MAX = 60

/** Runs at boot. Costs nothing for people without the engine. */
export async function startMlx(): Promise<void> {
  if (!(await isMlxEngineInstalled())) {
    return
  }

  await resetMlxWorkDir()
  await startMlxServer()
  await syncEndpoint()
}

export function stopMlx(): void {
  stopMlxWorker()
}

export async function mlxStatus(): Promise<MlxStatusResponse> {
  const [engine, models] = await Promise.all([mlxEngineView(), listInstalledModels()])

  return {
    engine,
    models: await Promise.all(models.map(modelViewOf)),
    memoryLimitBytes: memoryLimitBytes(),
  }
}

export function installMlxEngine(): void {
  startMlxEngineInstall(() => {
    void startMlx().catch(logSyncError)
  })
}

export async function uninstallMlxEngine(): Promise<void> {
  mlxSystemEndpoint.isEnabled = false
  stopMlxWorker()
  await removeMlxEngine()
  refreshPicker()
}

export async function addMlxModel(body: MlxAddBody): Promise<MlxStatusResponse> {
  if (!body.hasAcceptedLicense) {
    throw new HttpError(400, 'Confirm that you read the license first')
  }

  const { check, match } = await requireSupported(body)
  const now = new Date().toISOString()

  const model: MlxInstalledModel = {
    id: modelIdOf(check.repoId),
    repoId: check.repoId,
    revision: body.revision,
    layoutId: match.layoutId,
    runtime: match.runtime,
    base: match.base,
    kind: match.kind,
    name: body.name,
    icon: body.icon,
    files: [...match.files],
    licenseName: check.license?.name ?? check.license?.id ?? null,
    acceptedLicenseAt: now,
    addedAt: now,
    presets: [],
    installedAt: null,
  }

  await createInstalledModel(model)
  startModelDownload(model, handleInstalled)

  return mlxStatus()
}

interface SupportedRepo {
  check: MlxRepoCheck
  match: MlxRepoMatch
}

/** Checks again on the server, so the window cannot add something the check refused. */
async function requireSupported(body: MlxAddBody): Promise<SupportedRepo> {
  const link = parseRepoLink(body.link)

  if (isNil(link)) {
    throw new HttpError(400, 'Paste a Hugging Face model link')
  }

  const check = await checkMlxLink({ repoId: link.repoId, revision: body.revision })
  const { match } = check

  if (check.result === 'unsupported' || isNil(match)) {
    throw new HttpError(400, check.reason ?? 'This model is not supported')
  }

  if (!match.isRunnable) {
    throw new HttpError(400, 'The engine cannot run this kind of model yet.')
  }

  return { check, match }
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
  await patchInstalledModel(id, body)
  refreshPicker()

  return mlxStatus()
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

/** `owner/Name-4bit` as an id that is safe in a path and in the protocol. */
function modelIdOf(repoId: string): string {
  return repoId
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .slice(0, ID_MAX)
}

function handleInstalled(): void {
  void syncEndpoint().catch(logSyncError)
}

/** The endpoint exists only while there is something to pick. */
async function syncEndpoint(): Promise<void> {
  const models = await listInstalledModels()

  mlxSystemEndpoint.isEnabled = models.some((model) => {
    return !isNil(model.installedAt)
  })

  refreshPicker()
  await probeEnabledEndpoints()
}

function refreshPicker(): void {
  resetCustomProviders()
  clearModelCatalog()
}

function logSyncError(error: unknown): void {
  console.error('[mlx] start failed', error)
}
