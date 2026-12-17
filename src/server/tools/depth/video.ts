import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { etaSecondsOf } from '@/core/progress'
import type { DepthMapToolInputs } from '@/core/tools/depth-map'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'

import { removeTempDir } from '../../fs/temp-dir'
import { runScratchDirPath } from '../../jobs/tool-run-outputs'
import { createDepthSetup } from '../blur-background/depth'
import type { DepthRange } from '../blur-background/engine'
import { setProgress } from '../common'
import { assertFrameLimit, expectedFrameCount, probeVideo, type VideoInfo } from '../video/frames'
import { isVideoToolMockMode, mockDepthClip } from '../video/mock'
import { copyOutput } from '../video/output'
import { openRawEncoder, readRawFrames } from '../video/raw-frames'
import { emitMockClipProgress } from '../video/raw-upscale'
import { depthBytesOf } from './map'
import { grayFrame } from './rgb'

const FRAME_PROGRESS_MAX = 80

export interface RunDepthVideoParams {
  id: string
  runId: string
  sourcePath: string
  inputs: DepthMapToolInputs
  signal: AbortSignal
  tempRoot?: string
}

interface DepthScratchParams {
  id: string
  sourcePath: string
  meta: VideoInfo
  inputs: DepthMapToolInputs
  totalFrames: number
  depthPath: string
  signal: AbortSignal
}

interface DepthScratch {
  width: number
  height: number
  frames: number
  range: DepthRange
  depthMode: 'inverse' | 'metric'
}

interface EncodeDepthParams {
  id: string
  outPath: string
  sourcePath: string
  meta: VideoInfo
  inputs: DepthMapToolInputs
  scratch: DepthScratch
  depthPath: string
  signal: AbortSignal
}

async function writeDepthScratch(params: DepthScratchParams): Promise<DepthScratch> {
  const { id, sourcePath, meta, inputs, totalFrames, depthPath, signal } = params
  const setup = await createDepthSetup({ detail: inputs.detail })
  const startedAt = Date.now()
  let range: DepthRange = { min: Infinity, max: -Infinity }
  let width = 0
  let height = 0
  let frames = 0

  // The engine appends each map to this file, so the f32 buffers stay out of the parent and its IPC replies.
  await fs.writeFile(depthPath, new Uint8Array(0))

  for await (const frame of readRawFrames({
    sourcePath,
    width: meta.width,
    height: meta.height,
    signal,
  })) {
    signal.throwIfAborted()

    const map = await setup.executor.runScratch(
      {
        data: frame,
        width: meta.width,
        height: meta.height,
        path: depthPath,
        index: frames,
      },
      signal,
    )

    if (frames === 0) {
      width = map.width
      height = map.height
    } else if (map.width !== width || map.height !== height) {
      throw new Error('The depth model changed size between frames')
    }

    frames += 1
    range = { min: Math.min(range.min, map.min), max: Math.max(range.max, map.max) }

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

  let finalRange = range

  if (range.min === Infinity) {
    finalRange = { min: 0, max: 0 }
  }

  return {
    width,
    height,
    frames,
    range: finalRange,
    depthMode: setup.depthMode,
  }
}

async function encodeDepthClip(params: EncodeDepthParams): Promise<void> {
  const { id, outPath, sourcePath, meta, inputs, scratch, depthPath, signal } = params
  const mapBytes = scratch.width * scratch.height * 4
  const scratchBuffer = new ArrayBuffer(mapBytes)
  const scratchView = Buffer.from(scratchBuffer)
  const depthView = new Float32Array(scratchBuffer)
  const handle = await fs.open(depthPath, 'r')

  const isSourceSized = scratch.width === meta.width && scratch.height === meta.height
  let scaleTo: PixelSize | undefined

  if (!isSourceSized) {
    scaleTo = { width: meta.width, height: meta.height }
  }

  const encoder = openRawEncoder({
    outPath,
    sourcePath,
    width: scratch.width,
    height: scratch.height,
    fps: meta.fps,
    audioCodec: meta.audioCodec,
    shouldKeepAudio: false,
    scaleTo,
    signal,
  })

  const startedAt = Date.now()

  try {
    let index = 0

    while (index < scratch.frames) {
      signal.throwIfAborted()

      const { bytesRead } = await handle.read(scratchView, 0, mapBytes, index * mapBytes)

      if (bytesRead !== mapBytes) {
        throw new Error('The depth scratch ended before its frames')
      }

      const bytes = depthBytesOf({
        data: depthView,
        depthMode: scratch.depthMode,
        range: scratch.range,
        isNearDark: inputs.invert,
      })

      await encoder.write(grayFrame(bytes))

      const progress =
        FRAME_PROGRESS_MAX + Math.round(((index + 1) / scratch.frames) * (100 - FRAME_PROGRESS_MAX))

      await setProgress({
        id,
        progress,
        etaSeconds: etaSecondsOf({
          done: index + 1,
          total: scratch.frames,
          elapsedMs: Date.now() - startedAt,
        }),
      })

      index += 1
    }

    await encoder.close()
    await setProgress({ id, progress: 100, etaSeconds: 0 })
  } catch (error) {
    await encoder.abort()

    throw error
  } finally {
    await handle.close()
  }
}

/**
 * Runs Depth map over one video and returns the gray MP4.
 */
export async function runDepthVideo(params: RunDepthVideoParams): Promise<ToolOutput> {
  const { id, runId, sourcePath, inputs, signal, tempRoot } = params
  const meta = await probeVideo(sourcePath)
  const totalFrames = expectedFrameCount(meta)

  assertFrameLimit(totalFrames)

  let tempDir = runScratchDirPath(id)

  if (!isNil(tempRoot)) {
    tempDir = path.join(tempRoot, `run-${id}`)
  }

  const tempOut = path.join(tempDir, 'depth.mp4')
  const depthPath = path.join(tempDir, 'depth.f32')

  await fs.mkdir(tempDir, { recursive: true })

  try {
    if (isVideoToolMockMode()) {
      const clip = await mockDepthClip({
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
      const scratch = await writeDepthScratch({
        id,
        sourcePath,
        meta,
        inputs,
        totalFrames,
        depthPath,
        signal,
      })

      await encodeDepthClip({
        id,
        outPath: tempOut,
        sourcePath,
        meta,
        inputs,
        scratch,
        depthPath,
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
      label: TOOL_CATALOG.depth_map.label,
    }
  } finally {
    await removeTempDir(tempDir)
  }
}
