import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput } from '@/core/schemas/tool-record'
import { UpscaleToolInputSchema } from '@/core/tools/tool-inputs'
import { modelMissingError } from '@/core/tools/tool-types'

import { appendEditVersion } from '../../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { readEditStack } from '../../repos/edit-stacks'
import { loadTool, updateTool } from '../../repos/tools'
import { resolveToolSource, type SourceImage } from '../source'
import { executorTileSize, type TileExecutor, upscaleImage } from './engine'
import { isUpscaleMockMode, mockExecutor } from './mock'
import { createRealEsrExecutor, ModelMissingError } from './realesr'

export interface RunUpscaleParams {
  id: string
}

function rootVersion(source: SourceImage): EditVersion {
  return {
    id: randomUUID(),
    parentId: null,
    toolId: 'original',
    file: source.ref,
    width: source.width,
    height: source.height,
    hasAlpha: source.hasAlpha,
    label: 'Original',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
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

async function failModelMissing(id: string, modelId: string): Promise<void> {
  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      return null
    }

    return { ...current, status: 'failed', error: modelMissingError(modelId) }
  })
}

interface PrimaryOutputParams {
  file: string
  width: number
  height: number
}

function primaryOutput(params: PrimaryOutputParams): ToolOutput {
  return {
    index: 0,
    kind: 'image',
    file: params.file,
    role: 'primary',
    width: params.width,
    height: params.height,
  }
}

export async function runUpscaleTool(params: RunUpscaleParams): Promise<ToolOutput[]> {
  const { id } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (record.role !== 'upscale') {
    throw new HttpError(400, 'Tool is not an upscaler')
  }

  const inputs = UpscaleToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid upscale input')
  }

  try {
    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
      action: 'Upscale',
    })

    const stack = await readEditStack(source.recordId)
    let root: EditVersion | null = null

    if (isNil(stack)) {
      root = rootVersion(source)
    }

    const executor = await createExecutor(inputs.data.modelId)
    const tileSize = await executorTileSize(executor)

    const result = await upscaleImage({
      source: source.file,
      scale: inputs.data.scale,
      executor,
      plan: null,
      tileSize,
    })

    const versionId = randomUUID()
    const ext = result.format === 'png' ? 'png' : 'jpg'
    const name = editVersionFileName({ versionId, ext })
    const dir = editRecordDir(source.recordId)

    await fs.mkdir(dir, { recursive: true })
    await writeFileAtomic(path.join(dir, name), result.data)

    await appendEditVersion({
      recordId: source.recordId,
      root,
      parentId: record.fromVersionId,
      version: {
        id: versionId,
        parentId: null,
        toolId: id,
        file: editVersionRef({ recordId: source.recordId, name }),
        width: result.width,
        height: result.height,
        hasAlpha: result.hasAlpha,
        label: `Upscale ${String(inputs.data.scale)}x`,
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    })

    const file = path.join(dir, name)
    const outputs = [primaryOutput({ file, width: result.width, height: result.height })]

    await updateTool(id, (current) => {
      return { ...current, outputs, progress: 100 }
    })

    return outputs
  } catch (error) {
    if (error instanceof ModelMissingError) {
      await failModelMissing(id, error.modelId)
    }

    throw error
  }
}
