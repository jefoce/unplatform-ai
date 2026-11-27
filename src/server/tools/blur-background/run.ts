import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'
import type { DepthMode } from '@/core/models/model-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolOutput } from '@/core/schemas/tool-record'
import type { BlurBackgroundRequest, BlurPreviewRequest } from '@/core/tools/blur-background'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { BlurBackgroundToolInputSchema } from '@/core/tools/tool-inputs'

import { appendEditVersion } from '../../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { readEditStack } from '../../repos/edit-stacks'
import { loadTool } from '../../repos/tools'
import { createTtlCache, type TtlLoadResult } from '../../sync/ttl-cache'
import { encodeResult } from '../clean-up/compose'
import { recordSourceId, versionOutputs } from '../common'
import { resolveToolSource, rootVersion } from '../source'
import { resolveDepth } from './depth'
import { blurPixels, type DepthMap, normalizeDepth, orientDepth, type RgbaImage } from './engine'
import { isBlurMockMode, mockDepthExecutor } from './mock'
import { createDepthExecutor, type DepthExecutor } from './session'

interface RgbaSource extends RgbaImage {
  format: string | undefined
  hasAlpha: boolean
}

interface ResizeParams {
  image: RgbaImage
  maxSide: number
}

interface ReadDepthParams {
  image: RgbaImage
  executor: DepthExecutor
  depthMode: DepthMode
}

interface DepthSetup {
  executor: DepthExecutor
  modelId: string
  depthMode: DepthMode
}

interface RunBlurParams {
  request: BlurBackgroundRequest
}

interface RunPreviewParams {
  request: BlurPreviewRequest
}

interface BlurDepthResult {
  modelId: string
}

interface BlurPreviewSource {
  image: RgbaSource
  depth: DepthMap
}

interface BlurRunResult {
  versionId: string
  depth: BlurDepthResult
}

export interface BlurPreviewResult {
  image: string
}

// The decoded image rides with the depth map, so a strength change skips the decode.
const previewCache = createTtlCache<BlurPreviewSource>({
  key: 'blurPreview',
  okTtlMs: 10 * 60_000,
  failTtlMs: 30_000,
})

async function readSource(file: string): Promise<RgbaSource> {
  const metadata = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS).metadata()
  })

  const { data, info } = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    data: Buffer.from(data),
    width: info.width,
    height: info.height,
    format: metadata.format,
    hasAlpha: metadata.hasAlpha ?? false,
  }
}

function resized(params: ResizeParams): Promise<RgbaImage> {
  const { image, maxSide } = params
  const longSide = Math.max(image.width, image.height)

  if (longSide <= maxSide) {
    return Promise.resolve(image)
  }

  return sharpQueue.run(async () => {
    const { data, info } = await sharp(image.data, {
      raw: { width: image.width, height: image.height, channels: 4 },
    })
      .resize({ width: maxSide, height: maxSide, fit: 'inside', kernel: 'lanczos3' })
      .raw()
      .toBuffer({ resolveWithObject: true })

    return { data: Buffer.from(data), width: info.width, height: info.height }
  })
}

async function loadDepth(params: ReadDepthParams): Promise<DepthMap> {
  const { image, executor, depthMode } = params
  const small = await resized({ image, maxSide: BLUR_PREVIEW_MAX_SIDE_PX })
  const map = await executor.run(small)

  return {
    data: orientDepth(normalizeDepth(map.data), depthMode),
    width: map.width,
    height: map.height,
  }
}

async function createDepth(): Promise<DepthSetup> {
  if (isBlurMockMode()) {
    return {
      executor: mockDepthExecutor,
      modelId: 'mock',
      depthMode: 'inverse',
    }
  }

  const depth = await resolveDepth()

  return {
    executor: createDepthExecutor({
      modelPath: depth.modelPath,
      size: depth.preprocessor.size,
      multipleOf: depth.preprocessor.multipleOf,
      resample: depth.preprocessor.resample,
      mean: depth.preprocessor.mean,
      std: depth.preprocessor.std,
    }),
    modelId: depth.model.id,
    depthMode: depth.model.depthMode ?? 'inverse',
  }
}

async function runBlurBackground(params: RunBlurParams): Promise<BlurRunResult> {
  const { request } = params

  const source = await resolveToolSource({
    record: { source: { recordKind: 'image', recordId: request.recordId } },
    fromVersionId: request.fromVersionId ?? null,
    kind: 'image',
    action: TOOL_CATALOG.blur_background.verb,
  })

  const image = await readSource(source.file)
  const depthSetup = await createDepth()

  const depth = await loadDepth({
    image,
    executor: depthSetup.executor,
    depthMode: depthSetup.depthMode,
  })

  const pixels = await blurPixels({ image, depth, strength: request.strength })

  const encoded = await encodeResult({
    pixels,
    width: image.width,
    height: image.height,
    format: image.format,
  })

  const stack = await readEditStack(source.recordId)
  let root: EditVersion | null = null

  if (isNil(stack)) {
    root = rootVersion(source)
  }

  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: encoded.ext })
  const dir = editRecordDir(source.recordId)

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(path.join(dir, name), encoded.data)

  await appendEditVersion({
    recordId: source.recordId,
    root,
    parentId: source.parentVersionId,
    version: {
      id: versionId,
      parentId: null,
      toolId: 'blur-background',
      file: editVersionRef({ recordId: source.recordId, name }),
      width: image.width,
      height: image.height,
      hasAlpha: image.hasAlpha,
      masks: [],
      label: TOOL_CATALOG.blur_background.label,
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  return {
    versionId,
    depth: { modelId: depthSetup.modelId },
  }
}

export async function runBlurPreview(params: RunPreviewParams): Promise<BlurPreviewResult> {
  const { request } = params

  const cached = await previewCache.get(`${request.recordId}:${request.versionId}`, async () => {
    const source = await resolveToolSource({
      record: { source: { recordKind: 'image', recordId: request.recordId } },
      fromVersionId: request.versionId,
      kind: 'image',
      action: 'Blur preview',
    })

    const image = await readSource(source.file)
    const depthSetup = await createDepth()

    const depth = await loadDepth({
      image,
      executor: depthSetup.executor,
      depthMode: depthSetup.depthMode,
    })

    return { value: { image, depth }, isOk: true } satisfies TtlLoadResult<BlurPreviewSource>
  })

  const preview = await resized({ image: cached.image, maxSide: request.maxSide })

  const pixels = await blurPixels({
    image: preview,
    depth: cached.depth,
    strength: request.strength,
  })

  const encoded = await encodeResult({
    pixels,
    width: preview.width,
    height: preview.height,
    format: 'png',
  })

  return { image: `data:image/png;base64,${encoded.data.toString('base64')}` }
}

export interface RunBlurBackgroundToolParams {
  id: string
}

/**
 * Blur background runner for the tool queue.
 */
export async function runBlurBackgroundTool(
  params: RunBlurBackgroundToolParams,
): Promise<ToolOutput[]> {
  const { id } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (!isRecordSource(record.source) || record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Blur background works on images only')
  }

  const inputs = BlurBackgroundToolInputSchema.parse(record.inputs)

  const result = await runBlurBackground({
    request: {
      recordId: recordSourceId(record),
      fromVersionId: record.fromVersionId ?? undefined,
      strength: inputs.strength,
    },
  })

  return versionOutputs({ recordId: recordSourceId(record), versionId: result.versionId })
}
