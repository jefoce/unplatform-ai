import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import {
  DEFAULT_MATTING_FIT,
  DEFAULT_MATTING_KERNEL,
  DEFAULT_MATTING_NORMALIZATION,
  DEFAULT_MODEL_ID_BY_ROLE,
} from '@/core/models/model-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput } from '@/core/schemas/tool-record'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { RemoveBackgroundToolInputSchema } from '@/core/tools/tool-inputs'

import { appendEditVersion } from '../../edits/append-version'
import {
  editMaskFileName,
  editRecordDir,
  editVersionFileName,
  editVersionRef,
} from '../../edits/edit-files'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { readEditStack } from '../../repos/edit-stacks'
import { loadTool, updateTool } from '../../repos/tools'
import { failModelMissing, primaryOutput } from '../common'
import { resolveToolSource, rootVersion } from '../source'
import { type MattingExecutor, removeBackgroundImage } from './engine'
import { isMattingMockMode, mockMattingExecutor } from './mock'
import { createMattingSessionExecutor, ModelMissingError } from './session'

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
      kind: 'image',
    })

    const stack = await readEditStack(source.recordId)
    let root: EditVersion | null = null

    if (isNil(stack)) {
      root = rootVersion(source)
    }

    const executor = await createExecutor(inputs.data.modelId)

    const result = await removeBackgroundImage({
      source: source.file,
      edge: inputs.data.edge,
      executor,
    })

    signal?.throwIfAborted()

    const versionId = randomUUID()
    const name = editVersionFileName({ versionId, ext: 'png' })
    const maskName = editMaskFileName({ versionId, index: 0, ext: 'png' })
    const dir = editRecordDir(source.recordId)

    await fs.mkdir(dir, { recursive: true })
    await writeFileAtomic(path.join(dir, name), result.data)
    await writeFileAtomic(path.join(dir, maskName), result.mask)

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
        hasAlpha: true,
        masks: [editVersionRef({ recordId: source.recordId, name: maskName })],
        label: TOOL_CATALOG.remove_background.label,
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
      await failModelMissing(id, error.models)
    }

    throw error
  }
}
