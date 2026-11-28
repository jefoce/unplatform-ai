import 'server-only'

import { isNil } from 'lodash-es'

import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { UpscaleToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { writeRunTempFile } from '../../jobs/tool-run-outputs'
import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { loadTool } from '../../repos/tools'
import { failModelMissing, recordSourceId } from '../common'
import { resolveToolSource } from '../source'
import { executorTileSize, type TileExecutor, upscaleImage } from './engine'
import { isUpscaleMockMode, mockExecutor } from './mock'
import { createRealEsrExecutor, ModelMissingError } from './realesr'

export interface RunUpscaleParams {
  id: string
  signal?: AbortSignal
}

async function createExecutor(modelId: string | undefined): Promise<TileExecutor> {
  if (isUpscaleMockMode()) {
    return mockExecutor
  }

  const requestedId = modelId ?? DEFAULT_MODEL_ID_BY_ROLE.upscale
  const model = findBuiltinModelForRole({ role: 'upscale', modelId })

  if (isNil(model)) {
    throw new ModelMissingError(requestedId)
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError(model.id)
  }

  return createRealEsrExecutor({
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
  })
}

export async function runUpscaleTool(params: RunUpscaleParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (record.role !== 'upscale') {
    throw new HttpError(400, 'Tool is not an upscaler')
  }

  const recordId = recordSourceId(record)
  const inputs = UpscaleToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid upscale input')
  }

  try {
    signal?.throwIfAborted()

    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
      kind: 'image',
      action: TOOL_CATALOG.upscale.verb,
    })

    const executor = await createExecutor(inputs.data.modelId)
    const tileSize = await executorTileSize(executor)

    const result = await upscaleImage({
      source: source.file,
      scale: inputs.data.scale,
      executor,
      plan: null,
      tileSize,
      signal,
    })

    const ext = result.format === 'png' ? 'png' : 'jpg'
    const file = await writeRunTempFile({ recordId, ext, data: result.data })

    return [
      {
        file,
        kind: 'image',
        width: result.width,
        height: result.height,
        hasAlpha: result.hasAlpha,
        label: `${TOOL_CATALOG.upscale.verb} ${String(inputs.data.scale)}x`,
      },
    ]
  } catch (error) {
    if (error instanceof ModelMissingError) {
      await failModelMissing(id, error.models)
    }

    throw error
  }
}
