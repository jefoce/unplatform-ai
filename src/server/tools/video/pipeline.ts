import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { TilePlan, UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import { removeBackgroundImage } from '../matting/engine'
import type { MattingExecutor } from '../matting/types'
import { type TileExecutor, upscaleImage } from '../upscale/engine'
import { compositeGreenScreen } from './executors'
import { frameFileName, videoContainerFor, type VideoInfo } from './frames'
import { copyFrame, writeMockGreenFrame } from './mock'
import { type SourceVideo } from './source'

// Frame work ends below 100 so encode and publish still move the bar.
const FRAME_PROGRESS_MAX = 80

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
  onProgress: (progress: number) => Promise<void>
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

  if (mode.mattingMock) {
    await writeMockGreenFrame({ source: frame, target })

    return
  }

  if (mode.isUpscale) {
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

    return
  }

  if (isNil(mode.mattingExecutor)) {
    throw new Error('Matting executor is missing')
  }

  const result = await removeBackgroundImage({
    source: frame,
    edge: mode.edge,
    executor: mode.mattingExecutor,
    signal,
  })

  await fs.writeFile(target, await compositeGreenScreen(result.data))
}

export async function processFrames(params: ProcessFramesParams): Promise<void> {
  const { frames, outputDir, mode, signal, onProgress } = params
  const total = frames.length
  let done = 0

  for (const frame of frames) {
    requireAbort(signal)

    const target = path.join(outputDir, frameFileName(done))

    await processFrame({ frame, target, mode, signal })

    done += 1

    await fs.unlink(frame).catch(() => {
      return null
    })

    await onProgress(Math.round((done / total) * FRAME_PROGRESS_MAX))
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
