import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { etaSecondsOf } from '@/core/progress'
import type { TilePlan, UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import { decodeImage, encodePng, prepareMattingInput } from '../matting/engine'
import type { MattingExecutor } from '../matting/types'
import { type TileExecutor, upscaleImage } from '../upscale/engine'
import { frameFileName, videoContainerFor, type VideoInfo } from './frames'
import { copyFrame } from './mock'
import { type SourceVideo } from './source'

// Frame work ends below 100 so encode and publish still move the bar.
const FRAME_PROGRESS_MAX = 80

export type FrameProgress = (progress: number, etaSeconds: number | null) => Promise<void>

export interface ToolPlan {
  isUpscale: boolean
  isMatting: boolean
  scale: UpscaleScale
  edge: ToolEdgeMode
  modelId: string | null
}

export interface FrameMode {
  isMock: boolean
  mattingMock: boolean
  isUpscale: boolean
  isMatting: boolean
  scale: UpscaleScale
  edge: ToolEdgeMode
  tilePlan: TilePlan | null
  tileSize: number
  upscaleExecutor: TileExecutor | null
  mattingExecutor: MattingExecutor | null
}

interface ProcessFramesParams {
  frames: string[]
  outputDir: string
  mode: FrameMode
  signal: AbortSignal
  onProgress: FrameProgress
}

interface ProcessFrameParams {
  frame: string
  target: string
  mode: FrameMode
  signal: AbortSignal
}

interface OutputSizeParams {
  meta: VideoInfo
  plan: ToolPlan
  isMock: boolean
}

export interface OutputSize {
  width: number
  height: number
}

function requireAbort(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('Tool cancelled')
  }
}

async function processFrame(params: ProcessFrameParams): Promise<void> {
  const { frame, target, mode, signal } = params

  if (mode.isMock) {
    await copyFrame({ source: frame, target })

    return
  }

  if (mode.isMatting) {
    const executor = mode.mattingExecutor

    if (isNil(executor) || isNil(executor.runGreenBatch)) {
      throw new Error('The matting executor cannot composite the green screen')
    }

    const original = await decodeImage(frame)
    const model = await executor.modelInfo()
    const input = await prepareMattingInput({ buffer: original, model })

    const [rgb] = await executor.runGreenBatch({
      originals: [original],
      inputs: [input.buffer],
      model,
      contents: [input.content],
      edge: mode.edge,
      signal,
    })

    if (isNil(rgb)) {
      throw new Error('The matting worker returned no frame')
    }

    const png = await encodePng({
      width: original.width,
      height: original.height,
      channels: 3,
      data: new Uint8ClampedArray(rgb),
    })

    await fs.writeFile(target, png)

    return
  }

  if (!mode.isUpscale) {
    throw new Error('Only upscale frames use the image loop')
  }

  if (isNil(mode.upscaleExecutor)) {
    throw new Error('Upscale executor is missing')
  }

  const result = await upscaleImage({
    source: frame,
    scale: mode.scale,
    executor: mode.upscaleExecutor,
    plan: mode.tilePlan,
    format: 'png',
    signal,
  })

  await fs.writeFile(target, result.data)
}

/**
 * Runs one video tool over PNG frames.
 * The engine smoke still needs files to test one engine in isolation.
 */
export async function processFrames(params: ProcessFramesParams): Promise<void> {
  const { frames, outputDir, mode, signal, onProgress } = params
  const total = frames.length
  const startedAt = Date.now()
  let done = 0

  for (const frame of frames) {
    requireAbort(signal)

    const target = path.join(outputDir, frameFileName(done))

    await processFrame({ frame, target, mode, signal })

    done += 1

    await fs.unlink(frame).catch(() => {
      return null
    })

    const etaSeconds = etaSecondsOf({ done, total, elapsedMs: Date.now() - startedAt })

    await onProgress(Math.round((done / total) * FRAME_PROGRESS_MAX), etaSeconds)
  }
}

export function outputSize(params: OutputSizeParams): OutputSize {
  const { meta, plan, isMock } = params

  if (!plan.isUpscale || isMock) {
    return { width: meta.width, height: meta.height }
  }

  return { width: meta.width * plan.scale, height: meta.height * plan.scale }
}

export function containerFor(source: SourceVideo): string {
  return videoContainerFor(source.file)
}

export function versionLabel(plan: ToolPlan): string {
  if (plan.isUpscale) {
    return `Upscale ${String(plan.scale)}x`
  }

  return 'Remove background (green)'
}
