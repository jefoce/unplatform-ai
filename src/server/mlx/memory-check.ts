import 'server-only'

import { isNil } from 'lodash-es'

import type { MlxAcceptedMemory, MlxMemoryBody } from '@/core/api/mlx'
import { budgetOf, type MlxMemoryView } from '@/core/mlx/memory-view'
import { modelSize, runChoiceOf } from '@/core/mlx/model-variant'

import { HttpError } from '../errors'
import { listInstalledModels, requireInstalledModel } from './installed-models'
import { acceptMemory, fitToMemory, memoryForRun, memoryViewOf, type MlxRun } from './memory-guard'
import { loadedModelBytes } from './worker'

/** Memory a run would need and what is free now, for the warning before it starts. */
export async function checkMlxMemory(body: MlxMemoryBody): Promise<MlxMemoryView> {
  const room = await memoryForRun(loadedModelBytes())

  return memoryViewOf(fitToMemory(await runOf(body), budgetOf(room)), room)
}

/** The user read the warning. Runs of this model and size may take that much until the app quits. */
export async function acceptMlxMemory(
  body: MlxMemoryBody,
  shown: MlxAcceptedMemory,
): Promise<void> {
  acceptMemory(await runOf(body), shown)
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
