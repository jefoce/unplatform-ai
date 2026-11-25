import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { UPSCALE_TILE_PX } from '@/core/constants'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput, ToolRecord } from '@/core/schemas/tool-record'
import { planTiles, type TilePlan, type UpscaleScale } from '@/core/tools/tiling/tile-plan'
import {
  RemoveBackgroundToolInputSchema,
  type ToolEdgeMode,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'
import { modelMissingError } from '@/core/tools/tool-types'

import { HttpError } from '../../errors'
import { STORAGE_TMP_DIR } from '../../paths'
import { readEditStack } from '../../repos/edit-stacks'
import { loadTool, updateTool } from '../../repos/tools'
import { ModelMissingError as MattingModelMissingError } from '../matting/session'
import { executorTileSize } from '../upscale/engine'
import { ModelMissingError as UpscaleModelMissingError } from '../upscale/realesr'
import { createMattingExecutor, createUpscaleExecutor } from './executors'
import { encodeFrames, extractFrames, probeVideo, removeTempDir, type VideoInfo } from './frames'
import { isVideoToolMockMode } from './mock'
import {
  containerFor,
  type FrameMode,
  outputSize,
  processFrames,
  type ToolPlan,
  versionLabel,
} from './pipeline'
import { resolveToolSource, rootVersion } from './source'
import { publishVersion } from './version'

export interface RunVideoToolParams {
  id: string
  signal: AbortSignal
}

function requireAbort(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('Tool cancelled')
  }
}

async function failModelMissing(id: string, modelId: string): Promise<void> {
  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      return null
    }

    return { ...current, status: 'failed', error: modelMissingError(modelId) }
  })
}

async function setProgress(id: string, progress: number): Promise<void> {
  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      return null
    }

    return { ...current, progress }
  })
}

interface ParsedUpscaleInput {
  scale: UpscaleScale
  modelId: string | null
}

interface ParsedMattingInput {
  edge: ToolEdgeMode
  modelId: string | null
}

function parseUpscaleInput(record: ToolRecord): ParsedUpscaleInput {
  const inputs = UpscaleToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid video upscale input')
  }

  return { scale: inputs.data.scale, modelId: inputs.data.modelId ?? null }
}

function parseMattingInput(record: ToolRecord): ParsedMattingInput {
  const inputs = RemoveBackgroundToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid video background removal input')
  }

  return { edge: inputs.data.edge, modelId: inputs.data.modelId ?? null }
}

function readPlan(record: ToolRecord): ToolPlan {
  if (record.role === 'upscale_video') {
    const input = parseUpscaleInput(record)

    return {
      isUpscale: true,
      isMatting: false,
      scale: input.scale,
      edge: 'soft',
      modelId: input.modelId,
    }
  }

  if (record.role === 'remove_background_video') {
    const input = parseMattingInput(record)

    return {
      isUpscale: false,
      isMatting: true,
      scale: 2,
      edge: input.edge,
      modelId: input.modelId,
    }
  }

  throw new HttpError(400, 'Tool is not a video tool')
}

async function readMode(plan: ToolPlan, isMock: boolean): Promise<FrameMode> {
  const isMattingMock = isMock && plan.isMatting

  const mode: FrameMode = {
    isMock: isMock && !isMattingMock,
    mattingMock: isMattingMock,
    isUpscale: plan.isUpscale,
    isMatting: plan.isMatting,
    scale: plan.scale,
    edge: plan.edge,
    tilePlan: null,
    tileSize: UPSCALE_TILE_PX,
    upscaleExecutor: null,
    mattingExecutor: null,
  }

  if (isMock) {
    return mode
  }

  if (plan.isUpscale) {
    mode.upscaleExecutor = await createUpscaleExecutor(plan.modelId)
    mode.tileSize = await executorTileSize(mode.upscaleExecutor)
  }

  if (plan.isMatting) {
    mode.mattingExecutor = await createMattingExecutor(plan.modelId)
  }

  return mode
}

interface TilePlanForParams {
  meta: VideoInfo
  mode: FrameMode
  plan: ToolPlan
}

function tilePlanFor(params: TilePlanForParams): TilePlan {
  const { meta, mode, plan } = params

  return planTiles({
    width: meta.width,
    height: meta.height,
    scale: plan.scale,
    tileSize: mode.tileSize,
  })
}

/**
 * Runs one video tool frame by frame.
 * Temp frames are removed on every exit path.
 */
export async function runVideoTool(params: RunVideoToolParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  const plan = readPlan(record)
  const isMock = isVideoToolMockMode()

  try {
    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
    })

    const stack = await readEditStack(source.recordId)
    const mode = await readMode(plan, isMock)
    let root: EditVersion | null = null

    if (isNil(stack)) {
      root = rootVersion(source)
    }

    requireAbort(signal)

    const meta = await probeVideo(source.file)

    if (plan.isUpscale && !isMock) {
      mode.tilePlan = tilePlanFor({ meta, mode, plan })
    }

    const tempDir = path.join(STORAGE_TMP_DIR, id)
    const inputDir = path.join(tempDir, 'in')
    const outputDir = path.join(tempDir, 'out')

    await fs.mkdir(outputDir, { recursive: true })

    try {
      const frames = await extractFrames({ sourcePath: source.file, outDir: inputDir, signal })

      await processFrames({
        frames,
        outputDir,
        mode,
        signal,
        onProgress: (progress) => {
          return setProgress(id, progress)
        },
      })

      requireAbort(signal)

      const container = containerFor(source)
      const tempOut = path.join(tempDir, `output.${container}`)
      const size = outputSize({ meta, plan, isMock })

      await encodeFrames({
        framesDir: outputDir,
        fps: meta.fps,
        sourcePath: source.file,
        outPath: tempOut,
        audioCodec: meta.audioCodec,
        signal,
      })

      requireAbort(signal)

      const outputs = await publishVersion({
        id,
        source,
        root,
        parentId: record.fromVersionId ?? null,
        tempOut,
        container,
        width: size.width,
        height: size.height,
        durationSec: meta.durationSec,
        hasAlpha: false,
        label: versionLabel(plan),
      })

      await updateTool(id, (current) => {
        return { ...current, outputs, progress: 100 }
      })

      return outputs
    } finally {
      await removeTempDir(tempDir)
    }
  } catch (error) {
    if (error instanceof UpscaleModelMissingError || error instanceof MattingModelMissingError) {
      await failModelMissing(id, error.modelId)
    }

    throw error
  }
}
