import 'server-only'

import { isNil } from 'lodash-es'

import type { MlxMemoryBody } from '@/core/api/mlx'
import { estimateMlxMemoryBytes, type MlxMemoryView } from '@/core/mlx/memory'
import { variantSize } from '@/core/mlx/model-variant'

import { HttpError } from '../errors'
import { requireVariant } from './installed-models'
import { allowSwap, freeForMlxBytes, type MlxRun, runShapeOf } from './memory-guard'
import { loadedModelBytes } from './worker'

/** Memory a run would need and what is free now, for the warning before it starts. */
export async function checkMlxMemory(body: MlxMemoryBody): Promise<MlxMemoryView> {
  const run = await runOf(body)

  return {
    neededBytes: estimateMlxMemoryBytes(runShapeOf(run)),
    freeBytes: await freeForMlxBytes(loadedModelBytes()),
  }
}

/** The user read the warning. Runs of this model and size may use swap until the app quits. */
export async function acceptMlxSwap(body: MlxMemoryBody): Promise<void> {
  allowSwap(await runOf(body))
}

async function runOf(body: MlxMemoryBody): Promise<MlxRun> {
  const variant = await requireVariant(body.model)
  const { resolution, aspectRatio } = body
  const size = variantSize({ variant, resolution, aspectRatio })

  if (isNil(size)) {
    throw new HttpError(400, 'Size is not supported')
  }

  let seconds: number | null = null

  if (variant.model.kind === 'video') {
    seconds = body.seconds
  }

  return { model: variant.model, ...size, seconds }
}
