import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { planTiles, type TilePlan } from '@/core/tools/tiling/tile-plan'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { copyRunTempFile } from '../../jobs/tool-run-outputs'
import { FfmpegError } from '../../media/ffmpeg'
import { STORAGE_TMP_DIR } from '../../paths'
import { loadTool } from '../../repos/tools'
import { assertVideoToolReady } from '../availability'
import { failModelMissing, toolRunId } from '../common'
import { ModelMissingError as MattingModelMissingError } from '../matting/session'
import { resolveToolSource } from '../source'
import { ModelMissingError as UpscaleModelMissingError } from '../upscale/realesr'
import { encodeFrames } from './encode'
import {
  expectedFrameCount,
  extractFrames,
  probeVideo,
  removeTempDir,
  type VideoInfo,
} from './frames'
import { isVideoToolMockMode } from './mock'
import {
  containerFor,
  type FrameMode,
  outputSize,
  processFrames,
  type ToolPlan,
  versionLabel,
} from './pipeline'
import { readMode, readPlan, requireAbort, setProgress } from './plan'
import { runRawMattingVideo } from './raw-video'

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
  plan: ToolPlan
  mode: FrameMode
  tempDir: string
  tempOut: string
  signal: AbortSignal
}

async function runFrames(params: RunFramesParams): Promise<string | undefined> {
  const { id, sourcePath, meta, plan, mode, tempDir, tempOut, signal } = params

  const onProgress = (progress: number) => {
    return setProgress(id, progress)
  }

  const totalFrames = expectedFrameCount(meta)

  if (plan.isMatting) {
    const provider = await runRawMattingVideo({
      sourcePath,
      outPath: tempOut,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      audioCodec: meta.audioCodec,
      mode,
      totalFrames,
      signal,
      onProgress,
    })

    if (mode.mattingMock) {
      return undefined
    }

    return provider ?? undefined
  }

  const inputDir = path.join(tempDir, 'in')
  const outputDir = path.join(tempDir, 'out')

  await fs.mkdir(outputDir, { recursive: true })

  const frames = await extractFrames({
    sourcePath,
    outDir: inputDir,
    signal,
    expectedFrames: totalFrames,
  })

  await processFrames({ frames, outputDir, mode, signal, onProgress })

  await encodeFrames({
    framesDir: outputDir,
    fps: meta.fps,
    sourcePath,
    outPath: tempOut,
    audioCodec: meta.audioCodec,
    signal,
  })

  return undefined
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

  await assertVideoToolReady()

  const recordId = toolRunId(record)
  const plan = readPlan(record)
  const isMock = isVideoToolMockMode()

  try {
    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
      kind: 'video',
    })

    const mode = await readMode(plan, isMock)

    requireAbort(signal)

    const meta = await probeVideo(source.file)

    if (plan.isUpscale && !isMock) {
      mode.tilePlan = tilePlanFor({ meta, mode, plan })
    }

    const tempDir = path.join(STORAGE_TMP_DIR, recordId)
    const container = containerFor(source)

    await fs.mkdir(tempDir, { recursive: true })
    const tempOut = path.join(tempDir, `output.${container}`)
    const size = outputSize({ meta, plan, isMock })
    let epUsed: string | undefined

    try {
      epUsed = await runFrames({
        id,
        sourcePath: source.file,
        meta,
        plan,
        mode,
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
      await removeTempDir(path.join(STORAGE_TMP_DIR, recordId, 'in'))
      await removeTempDir(path.join(STORAGE_TMP_DIR, recordId, 'out'))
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
