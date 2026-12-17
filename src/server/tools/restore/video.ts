import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { RESTORE_MODEL_SIDE_PX } from '@/core/constants'
import { etaSecondsOf } from '@/core/progress'
import { type RestoreKind, restoreRunLabel } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { removeTempDir } from '../../fs/temp-dir'
import { runScratchDirPath } from '../../jobs/tool-run-outputs'
import { setProgress } from '../common'
import { assertFrameLimit, expectedFrameCount, probeVideo, type VideoInfo } from '../video/frames'
import { isVideoToolMockMode, mockRestoreClip } from '../video/mock'
import { copyOutput } from '../video/output'
import { openRawEncoder, type RawFramesParams, readRawFrames } from '../video/raw-frames'
import { emitMockClipProgress } from '../video/raw-upscale'
import { colorizeRgba } from './color-lab.mjs'
import { denoiseImage } from './denoise'
import { type FaceDetector, restoreFaces } from './faces'
import { isGrayRgba, type RgbaImage } from './image'
import { resolveRestoreModels, type RestoreModels } from './models'
import { createColorizer, createDenoiser, createFaceDetector, createFaceGenerator } from './session'
import { createTemporalSmoother, type TemporalSmoother } from './temporal'

const FRAME_PROGRESS_MAX = 99

export interface RunRestoreVideoParams {
  id: string
  runId: string
  sourcePath: string
  kind: RestoreKind
  signal: AbortSignal
  tempRoot?: string
}

interface RestoreFrameRun {
  smoother: TemporalSmoother
  process: (image: RgbaImage, signal: AbortSignal) => Promise<RgbaImage>
}

interface CreateRestoreFrameRunParams {
  kind: RestoreKind
  models: RestoreModels
}

interface ProcessRestoreFramesParams {
  id: string
  sourcePath: string
  meta: VideoInfo
  kind: RestoreKind
  totalFrames: number
  outPath: string
  signal: AbortSignal
}

function requirePath(value: string | undefined, model: string): string {
  if (isNil(value)) {
    throw new HttpError(409, `The ${model} model is not installed`)
  }

  return value
}

function createFaceRun(models: RestoreModels, smoother: TemporalSmoother): RestoreFrameRun {
  const base = createFaceDetector({ modelPath: requirePath(models.faceDetectorPath, 'face') })

  const detector: FaceDetector = {
    async detect(image, signal) {
      return smoother.smoothFaces(await base.detect(image, signal))
    },
  }

  const generator = createFaceGenerator({
    modelPath: requirePath(models.faceGeneratorPath, 'face restorer'),
  })

  return {
    smoother,
    async process(image, signal) {
      const restored = await restoreFaces({ image, detector, generator, signal })

      return restored.image
    },
  }
}

function createRestoreFrameRun(params: CreateRestoreFrameRunParams): RestoreFrameRun {
  const { kind, models } = params
  const smoother = createTemporalSmoother()

  if (kind === 'faces') {
    return createFaceRun(models, smoother)
  }

  if (kind === 'denoise') {
    const executor = createDenoiser({ modelPath: requirePath(models.denoiserPath, 'denoiser') })

    return {
      smoother,
      async process(image, signal) {
        return denoiseImage({ image, executor, signal })
      },
    }
  }

  const colorizer = createColorizer({ modelPath: requirePath(models.colorizerPath, 'colorizer') })

  return {
    smoother,
    async process(image, signal) {
      return colorizeRgba({ image, modelSide: RESTORE_MODEL_SIDE_PX }, async (gray) => {
        const plane = await colorizer.run(gray, signal)

        return { width: plane.width, height: plane.height, data: smoother.smoothAb(plane.data) }
      })
    },
  }
}

interface RgbaOfRgb24Params {
  frame: Buffer
  width: number
  height: number
}

function rgbaOfRgb24(params: RgbaOfRgb24Params): RgbaImage {
  const { frame, width, height } = params
  const data = new Uint8ClampedArray(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = frame[index * 3] ?? 0
    data[index * 4 + 1] = frame[index * 3 + 1] ?? 0
    data[index * 4 + 2] = frame[index * 3 + 2] ?? 0
    data[index * 4 + 3] = 255
  }

  return { width, height, data }
}

function rgb24OfRgba(image: RgbaImage): Buffer {
  const data = Buffer.alloc(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    data[index * 3] = image.data[index * 4] ?? 0
    data[index * 3 + 1] = image.data[index * 4 + 1] ?? 0
    data[index * 3 + 2] = image.data[index * 4 + 2] ?? 0
  }

  return data
}

async function hasColourFirstFrame(params: RawFramesParams): Promise<boolean> {
  for await (const frame of readRawFrames(params)) {
    return !(await isGrayRgba(rgbaOfRgb24({ frame, width: params.width, height: params.height })))
  }

  return false
}

async function processRestoreFrames(params: ProcessRestoreFramesParams): Promise<void> {
  const { id, sourcePath, meta, kind, totalFrames, outPath, signal } = params
  const models = await resolveRestoreModels(kind)
  const run = createRestoreFrameRun({ kind, models })

  const encoder = openRawEncoder({
    outPath,
    sourcePath,
    width: meta.width,
    height: meta.height,
    fps: meta.fps,
    audioCodec: meta.audioCodec,
    shouldKeepAudio: true,
    signal,
  })

  const startedAt = Date.now()
  let frames = 0
  let didCheckColor = false

  try {
    for await (const frame of readRawFrames({
      sourcePath,
      width: meta.width,
      height: meta.height,
      signal,
    })) {
      signal.throwIfAborted()

      const image = rgbaOfRgb24({ frame, width: meta.width, height: meta.height })

      run.smoother.sceneCutOf(image)

      const shouldCheckColor = kind === 'colorize' && !didCheckColor

      didCheckColor = didCheckColor || kind === 'colorize'

      if (shouldCheckColor && !(await isGrayRgba(image))) {
        throw new HttpError(409, RESTORE_COLOR_EXISTS_MESSAGE)
      }

      const restored = await run.process(image, signal)

      await encoder.write(rgb24OfRgba(restored))

      frames += 1
      const progress = Math.round((frames / Math.max(1, totalFrames)) * FRAME_PROGRESS_MAX)

      await setProgress({
        id,
        progress: Math.min(FRAME_PROGRESS_MAX, progress),
        etaSeconds: etaSecondsOf({
          done: frames,
          total: totalFrames,
          elapsedMs: Date.now() - startedAt,
        }),
      })
    }

    if (frames === 0) {
      throw new Error('The video has no frames to read')
    }

    await encoder.close()
    await setProgress({ id, progress: 100, etaSeconds: 0 })
  } catch (error) {
    await encoder.abort()

    throw error
  }
}

/**
 * Runs one Restore row over every frame of a video at the source size, fps and audio.
 */
export async function runRestoreVideo(params: RunRestoreVideoParams): Promise<ToolOutput> {
  const { id, runId, sourcePath, kind, signal, tempRoot } = params
  const meta = await probeVideo(sourcePath)
  const totalFrames = expectedFrameCount(meta)

  assertFrameLimit(totalFrames)

  let tempDir = runScratchDirPath(id)

  if (!isNil(tempRoot)) {
    tempDir = path.join(tempRoot, `run-${id}`)
  }

  const tempOut = path.join(tempDir, 'restore.mp4')

  await fs.mkdir(tempDir, { recursive: true })

  try {
    if (isVideoToolMockMode()) {
      // The mock generates its clip, so the source first frame still decides colour.
      const isColour =
        kind === 'colorize' &&
        (await hasColourFirstFrame({ sourcePath, width: meta.width, height: meta.height, signal }))

      if (isColour) {
        throw new HttpError(409, RESTORE_COLOR_EXISTS_MESSAGE)
      }

      const clip = await mockRestoreClip({
        width: meta.width,
        height: meta.height,
        durationSec: meta.durationSec,
        fps: meta.fps,
        container: 'mp4',
      })

      await fs.copyFile(clip, tempOut)

      await emitMockClipProgress({
        totalFrames,
        signal,
        onProgress: (progress, etaSeconds) => {
          return setProgress({ id, progress, etaSeconds })
        },
      })
    } else {
      await processRestoreFrames({
        id,
        sourcePath,
        meta,
        kind,
        totalFrames,
        outPath: tempOut,
        signal,
      })
    }

    const file = await copyOutput({ source: tempOut, runId, tempRoot })

    return {
      file,
      kind: 'video',
      width: meta.width,
      height: meta.height,
      durationSec: meta.durationSec,
      label: restoreRunLabel(kind),
    }
  } finally {
    await removeTempDir(tempDir)
  }
}
