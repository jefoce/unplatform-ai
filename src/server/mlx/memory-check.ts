import 'server-only'

import { isNil } from 'lodash-es'

import type { MlxMemoryBody } from '@/core/api/mlx'
import { estimateMlxMemoryBytes, type MlxMemoryView } from '@/core/mlx/memory'
import { modelSize, runChoiceOf } from '@/core/mlx/model-variant'

import { HttpError } from '../errors'
import { listInstalledModels, requireInstalledModel } from './installed-models'
import { allowSwap, fitToMemory, freeForMlxBytes, type MlxRun, runShapeOf } from './memory-guard'
import { loadedModelBytes } from './worker'

/** Memory a run would need and what is free now, for the warning before it starts. */
export async function checkMlxMemory(body: MlxMemoryBody): Promise<MlxMemoryView> {
  const freeBytes = await freeForMlxBytes(loadedModelBytes())
  const run = fitToMemory(await runOf(body), freeBytes)

  return { neededBytes: estimateMlxMemoryBytes(runShapeOf(run)), freeBytes }
}

/** The user read the warning. Runs of this model and size may use swap until the app quits. */
export async function acceptMlxSwap(body: MlxMemoryBody): Promise<void> {
  allowSwap(fitToMemory(await runOf(body), await freeForMlxBytes(loadedModelBytes())))
}

async function runOf(body: MlxMemoryBody): Promise<MlxRun> {
  const model = await requireInstalledModel(body.model)
  const { resolution, aspectRatio } = body
  const size = modelSize({ model, resolution, aspectRatio })

  if (isNil(size)) {
    throw new HttpError(400, 'Size is not supported')
  }

  const installed = await listInstalledModels()
  const run = body.local ?? { preset: null, loras: [] }
  let seconds: number | null = null

  if (model.kind === 'video') {
    seconds = body.seconds
  }

  const choice = runChoiceOf(model, { run, installed, hasReferences: body.hasReferences })

  return { model, ...size, seconds, choice, hasReferences: body.hasReferences }
}
