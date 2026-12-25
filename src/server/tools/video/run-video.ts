import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { planTiles, type TilePlan } from '@/core/tools/tiling/tile-plan'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { removeTempDir } from '../../fs/temp-dir'
import { FfmpegError } from '../../media/ffmpeg'
import { loadTool } from '../../repos/tools'
import { assertVideoToolReady } from '../availability'
import { failModelMissing, setProgress, toolRunId } from '../common'
import { ModelMissingError as MattingModelMissingError } from '../matting/session'
import { readFreeMemory } from '../onnx/memory-probe'
import { resolveToolSource } from '../source'
import { copyRunTempFile, runScratchDirPath } from '../tool-run-outputs'
import { ModelMissingError as UpscaleModelMissingError } from '../upscale/realesr'
import { assertFrameLimit, type VideoInfo } from './frames'
import { toolMemoryBudgetBytes } from './memory-budget'
import { isVideoToolMockMode, mockMattingClip, mockUpscaleClip } from './mock'
import {
  containerFor,
  type FrameMode,
  type OutputSize,
  outputSize,
  type ToolPlan,
  versionLabel,
} from './pipeline'
import { readMode, readPlan, requireAbort } from './plan'
import { emitMockClipProgress } from './raw-upscale'
import { runRawMattingVideo, runRawUpscaleVideo } from './raw-video'
import { scheduleVideo } from './video-schedule'

export interface RunVideoToolParams {
  id: string
  signal: AbortSignal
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

interface RunFramesParams {
  id: string
  sourcePath: string
  meta: VideoInfo
  totalFrames: number
  plan: ToolPlan
  mode: FrameMode
  size: OutputSize
  container: string
  tempDir: string
  tempOut: string
  signal: AbortSignal
}

async function runFrames(params: RunFramesParams): Promise<string | undefined> {
  const { id, sourcePath, meta, totalFrames, plan, mode, size, container, signal } = params
  const { tempDir, tempOut } = params

  const onProgress = (progress: number, etaSeconds: number | null) => {
    return setProgress({ id, progress, etaSeconds })
  }

  assertFrameLimit(totalFrames)

  if (plan.isUpscale && mode.isMock) {
    const clip = await mockUpscaleClip({
      width: size.width,
      height: size.height,
      durationSec: meta.durationSec,
      fps: meta.fps,
      container,
    })

    await fs.copyFile(clip, tempOut)
    await emitMockClipProgress({ totalFrames, signal, onProgress })

    return undefined
  }

  if (plan.isMatting && mode.mattingMock) {
    const clip = await mockMattingClip({
      width: size.width,
      height: size.height,
      durationSec: meta.durationSec,
      fps: meta.fps,
      container,
    })

    await fs.copyFile(clip, tempOut)
    await emitMockClipProgress({ totalFrames, signal, onProgress })

    return undefined
  }

  if (plan.isMatting) {
    const provider = await runRawMattingVideo({
      sourcePath,
      outPath: tempOut,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      audioCodec: meta.audioCodec,
      color: meta.color,
      mode,
      totalFrames,
      signal,
      onProgress,
    })

    return provider ?? undefined
  }

  const budgetBytes = toolMemoryBudgetBytes(await readFreeMemory())
  const spillDir = path.join(tempDir, 'spill')

  await runRawUpscaleVideo({
    sourcePath,
    outPath: tempOut,
    width: meta.width,
    height: meta.height,
    outWidth: size.width,
    outHeight: size.height,
    fps: meta.fps,
    audioCodec: meta.audioCodec,
    color: meta.color,
    mode,
    totalFrames,
    budgetBytes,
    spillDir,
    signal,
    onProgress,
  })

  return undefined
}

/**
 * Runs one video tool frame by frame.
 * Frames stream raw to the output, so no temp frame files are written.
 */
export async function runVideoTool(params: RunVideoToolParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  const recordId = toolRunId(record)
  const plan = readPlan(record)
  const isMock = isVideoToolMockMode()

  try {
    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
      kind: 'video',
    })

    // A missing source fails before the ffmpeg capability probes run.
    await assertVideoToolReady()

    const mode = await readMode(plan, isMock)

    requireAbort(signal)

    const { meta, totalFrames } = await scheduleVideo(source.file)

    if (plan.isUpscale && !isMock) {
      mode.tilePlan = tilePlanFor({ meta, mode, plan })
    }

    const tempDir = runScratchDirPath(record.id)
    const container = containerFor(source)

    await fs.mkdir(tempDir, { recursive: true })
    const tempOut = path.join(tempDir, `output.${container}`)
    const size = outputSize({ meta, plan })
    let epUsed: string | undefined

    try {
      epUsed = await runFrames({
        id,
        sourcePath: source.file,
        meta,
        totalFrames,
        plan,
        mode,
        size,
        container,
        tempDir,
        tempOut,
        signal,
      })

      requireAbort(signal)

      const file = await copyRunTempFile({ recordId, source: tempOut })

      return [
        {
          file,
          kind: 'video',
          width: size.width,
          height: size.height,
          durationSec: meta.durationSec,
          hasAlpha: false,
          label: versionLabel(plan),
          epUsed,
        },
      ]
    } finally {
      await removeTempDir(tempDir)
    }
  } catch (error) {
    if (error instanceof UpscaleModelMissingError || error instanceof MattingModelMissingError) {
      await failModelMissing(id, error.models)
    }

    if (error instanceof FfmpegError) {
      console.error(`[unplatform-ai] video tool ${id} failed`, error.message)

      throw new Error('The video tool failed', { cause: error })
    }

    throw error
  }
}
