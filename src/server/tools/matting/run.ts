import 'server-only'

import { isNil } from 'lodash-es'

import {
  DEFAULT_MATTING_FIT,
  DEFAULT_MATTING_KERNEL,
  DEFAULT_MATTING_NORMALIZATION,
} from '@/core/models/model-constants'
import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { RemoveBackgroundToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { loadTool } from '../../repos/tools'
import { failModelMissing } from '../common'
import { probeSourceMeta } from '../onnx/source-meta'
import { resolveToolSource } from '../source'
import { removeBackgroundImage, removeBackgroundImageJob } from './engine'
import { isMattingMockMode, mockMattingExecutor } from './mock'
import { createMattingSessionExecutor, ModelMissingError } from './session'
import type { MattingExecutor } from './types'

export interface RunRemoveBackgroundParams {
  id: string
  signal?: AbortSignal
}

async function createExecutor(modelId: string | undefined): Promise<MattingExecutor> {
  if (isMattingMockMode()) {
    return mockMattingExecutor
  }

  const requestedId = modelId ?? DEFAULT_MODEL_ID_BY_ROLE.matting
  const model = findBuiltinModelForRole({ role: 'matting', modelId })

  if (isNil(model)) {
    throw new ModelMissingError(requestedId)
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError(model.id)
  }

  return createMattingSessionExecutor({
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
    normalization: model.mattingNormalization ?? DEFAULT_MATTING_NORMALIZATION,
    fit: model.mattingFit ?? DEFAULT_MATTING_FIT,
    kernel: model.mattingKernel ?? DEFAULT_MATTING_KERNEL,
  })
}

export async function runRemoveBackgroundTool(
  params: RunRemoveBackgroundParams,
): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (record.role !== 'remove_background') {
    throw new HttpError(400, 'Tool is not a background remover')
  }

  const inputs = RemoveBackgroundToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid remove background input')
  }

  try {
    signal?.throwIfAborted()

    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
      probe: probeSourceMeta,
      kind: 'image',
    })

    const executor = await createExecutor(inputs.data.modelId)

    const job = { source: source.file, edge: inputs.data.edge, executor, signal }

    let result

    if (isMattingMockMode()) {
      result = await removeBackgroundImage(job)
    } else {
      result = await removeBackgroundImageJob(job)
    }

    signal?.throwIfAborted()

    return [
      {
        data: result.data,
        ext: 'png',
        kind: 'image',
        width: result.width,
        height: result.height,
        hasAlpha: true,
        maskData: result.mask,
        label: TOOL_CATALOG.remove_background.label,
        epUsed: result.epUsed,
      },
    ]
  } catch (error) {
    if (error instanceof ModelMissingError) {
      await failModelMissing(id, error.models)
    }

    throw error
  }
}
