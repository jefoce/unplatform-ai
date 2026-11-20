import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { type BuiltinModel, type ModelFile, modelFileName } from '@/core/models/model-schema'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageOutput, ImageSavedOutput } from '@/core/schemas/image-record'
import type { ToolOutput, ToolRecordSource, ToolSource } from '@/core/schemas/tool-record'
import { UpscaleToolInputSchema } from '@/core/tools/tool-inputs'
import { TOOL_MODEL_MISSING_ERROR } from '@/core/tools/tool-types'

import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { syncRecordEditSummary } from '../../edits/record-summary'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { listBuiltinModels } from '../../models/manifest'
import { isModelInstalled, modelFilePath } from '../../models/store'
import { readEditStack, saveEditStack } from '../../repos/edit-stacks'
import { imageOutputFile, loadImage } from '../../repos/images'
import { loadTool, updateTool } from '../../repos/tools'
import { withLock } from '../../sync/lock'
import { type TileExecutor, upscaleImage } from './engine'
import { isUpscaleMockMode, mockExecutor } from './mock'
import { createRealEsrExecutor, ModelMissingError } from './realesr'

export interface RunUpscaleParams {
  id: string
}

interface SourceImage {
  recordId: string
  file: string
  ref: string
  width: number
  height: number
  hasAlpha: boolean
}

interface SavedOutputParams {
  outputs: ImageOutput[]
  outputId: string | undefined
}

interface AppendVersionParams {
  recordId: string
  version: EditVersion
  root: EditVersion | null
}

function isRecordSource(source: ToolSource): source is ToolRecordSource {
  return 'recordKind' in source
}

function findSavedOutput(params: SavedOutputParams): ImageSavedOutput {
  const { outputs, outputId } = params

  const saved = outputs.filter((output): output is ImageSavedOutput => {
    return output.status === 'saved'
  })

  let found: ImageSavedOutput | undefined

  if (isNil(outputId)) {
    found = saved[0]
  } else {
    found = saved.find((output) => {
      return output.id === outputId
    })
  }

  if (isNil(found)) {
    throw new HttpError(404, 'Saved image not found')
  }

  return found
}

async function resolveSource(source: ToolSource): Promise<SourceImage> {
  if (!isRecordSource(source)) {
    throw new HttpError(400, 'Upscale works on history images only')
  }

  if (source.recordKind !== 'image') {
    throw new HttpError(400, 'Upscale works on images only')
  }

  const record = await loadImage(source.recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Record not found')
  }

  const output = findSavedOutput({ outputs: record.outputs, outputId: source.outputId })
  const file = imageOutputFile(output)

  if (isNil(file)) {
    throw new HttpError(404, 'Saved image file not found')
  }

  const metadata = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS).metadata()
  })

  return {
    recordId: record.id,
    file,
    ref: `images/${path.basename(output.file)}`,
    width: output.width,
    height: output.height,
    hasAlpha: metadata.hasAlpha ?? false,
  }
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

async function appendVersion(params: AppendVersionParams): Promise<void> {
  const { recordId, version, root } = params

  await withLock(recordId, async () => {
    let base = await readEditStack(recordId)

    if (isNil(base)) {
      if (isNil(root)) {
        throw new Error(`No edit stack for ${recordId}`)
      }

      base = { recordId, coverId: root.id, versions: [root] }
    }

    const next: EditVersion = { ...version, parentId: base.coverId }

    await saveEditStack({
      recordId,
      coverId: next.id,
      versions: [...base.versions, next],
    })
  })
}

function onnxFile(model: BuiltinModel): ModelFile {
  const file = model.files.find((item) => {
    return modelFileName(item.path).endsWith('.onnx')
  })

  if (isNil(file)) {
    throw new Error(`Upscale model ${model.id} has no ONNX file`)
  }

  return file
}

async function createExecutor(): Promise<TileExecutor> {
  if (isUpscaleMockMode()) {
    return mockExecutor
  }

  const model = listBuiltinModels().find((item) => {
    return item.toolRole === 'upscale'
  })

  if (isNil(model)) {
    throw new Error('No upscale model in the builtin manifest')
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError()
  }

  return createRealEsrExecutor({
    modelPath: modelFilePath({ model, file: onnxFile(model) }),
  })
}

async function failModelMissing(id: string): Promise<void> {
  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      return null
    }

    return { ...current, status: 'failed', error: TOOL_MODEL_MISSING_ERROR }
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
    const source = await resolveSource(record.source)
    const stack = await readEditStack(source.recordId)
    let root: EditVersion | null = null

    if (isNil(stack)) {
      root = rootVersion(source)
    }

    const executor = await createExecutor()

    const result = await upscaleImage({
      source: source.file,
      scale: inputs.data.scale,
      executor,
      plan: null,
    })

    const versionId = randomUUID()
    const ext = result.format === 'png' ? 'png' : 'jpg'
    const name = editVersionFileName({ versionId, ext })
    const dir = editRecordDir(source.recordId)

    await fs.mkdir(dir, { recursive: true })
    await writeFileAtomic(path.join(dir, name), result.data)

    await appendVersion({
      recordId: source.recordId,
      root,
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

    await syncRecordEditSummary(source.recordId)

    const file = path.join(dir, name)
    const outputs = [primaryOutput({ file, width: result.width, height: result.height })]

    await updateTool(id, (current) => {
      return { ...current, outputs, progress: 100 }
    })

    return outputs
  } catch (error) {
    if (error instanceof ModelMissingError) {
      await failModelMissing(id)
    }

    throw error
  }
}
