import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { mockRifeEngine } from '../src/server/tools/smooth-motion/mock'
import { runRawSmoothMotion } from '../src/server/tools/smooth-motion/stream'
import { probeVideo } from '../src/server/tools/video/frames'
import type { FrameMode } from '../src/server/tools/video/pipeline'
import { readRawFrames } from '../src/server/tools/video/raw-frames'
import { runRawMattingVideo, runRawUpscaleVideo } from '../src/server/tools/video/raw-video'
import { SMALL_CLIP_COLOR } from './helpers/video-color'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-raw-pipeline-'))

const FIXTURE = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

const BUDGET_BYTES = 1024 ** 3

const MOCK_UPSCALE: FrameMode = {
  isMock: true,
  mattingMock: false,
  isUpscale: true,
  isMatting: false,
  scale: 2,
  edge: 'soft',
  tilePlan: null,
  tileSize: 0,
  upscaleExecutor: null,
  mattingExecutor: null,
}

const MOCK_MATTING: FrameMode = {
  isMock: false,
  mattingMock: true,
  isUpscale: false,
  isMatting: true,
  scale: 2,
  edge: 'soft',
  tilePlan: null,
  tileSize: 0,
  upscaleExecutor: null,
  mattingExecutor: null,
}

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

async function listFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      files.push(...(await listFiles(full)))
    } else {
      files.push(full)
    }
  }

  return files
}

function isFrameFile(file: string): boolean {
  const ext = path.extname(file).toLowerCase()

  return ext === '.png' || ext === '.rgb'
}

async function countFrames(params: {
  file: string
  width: number
  height: number
}): Promise<number> {
  const { file, width, height } = params
  let count = 0

  for await (const frame of readRawFrames({
    sourcePath: file,
    width,
    height,
    color: SMALL_CLIP_COLOR,
    signal: AbortSignal.timeout(60_000),
  })) {
    expect(frame.length).toBe(width * height * 3)
    count += 1
  }

  return count
}

describe('raw video pipeline frame files', () => {
  it('writes no frame file for an upscale run', async () => {
    const outPath = path.join(root, 'upscale.mp4')
    const spillDir = path.join(root, 'upscale-spill')

    await runRawUpscaleVideo({
      sourcePath: FIXTURE,
      outPath,
      width: 320,
      height: 240,
      outWidth: 640,
      outHeight: 480,
      fps: 24,
      audioCodec: 'aac',
      mode: MOCK_UPSCALE,
      totalFrames: 24,
      budgetBytes: BUDGET_BYTES,
      spillDir,
      color: SMALL_CLIP_COLOR,
      signal: AbortSignal.timeout(60_000),
      onProgress: async () => {
        // Progress is covered by the frame progress test.
      },
    })

    const info = await probeVideo(outPath)
    const files = await listFiles(root)

    expect(info.width).toBe(640)
    expect(await countFrames({ file: outPath, width: 640, height: 480 })).toBe(24)
    expect(files.filter(isFrameFile)).toEqual([])
    await expect(fs.access(spillDir)).rejects.toThrow()
  })

  it('writes no frame file for a remove background run', async () => {
    const outPath = path.join(root, 'matting.mp4')

    const provider = await runRawMattingVideo({
      sourcePath: FIXTURE,
      outPath,
      width: 320,
      height: 240,
      fps: 24,
      audioCodec: 'aac',
      mode: MOCK_MATTING,
      totalFrames: 24,
      color: SMALL_CLIP_COLOR,
      signal: AbortSignal.timeout(60_000),
      onProgress: async () => {
        // Progress is covered by the frame progress test.
      },
    })

    const info = await probeVideo(outPath)
    const files = await listFiles(root)

    expect(provider).toBe('mock')
    expect(info.width).toBe(320)
    expect(await countFrames({ file: outPath, width: 320, height: 240 })).toBe(24)
    expect(files.filter(isFrameFile)).toEqual([])
  })

  it('writes no frame file for a smooth motion run', async () => {
    const outPath = path.join(root, 'smooth.mp4')
    const spillDir = path.join(root, 'smooth-spill')

    await runRawSmoothMotion({
      sourcePath: FIXTURE,
      outPath,
      width: 320,
      height: 240,
      fps: 48,
      sourceFps: 24,
      audioCodec: 'aac',
      shouldKeepAudio: true,
      mode: '2x',
      engine: mockRifeEngine,
      totalFrames: 24,
      budgetBytes: BUDGET_BYTES,
      spillDir,
      color: SMALL_CLIP_COLOR,
      signal: AbortSignal.timeout(60_000),
    })

    const info = await probeVideo(outPath)
    const files = await listFiles(root)

    expect(info.fps).toBeCloseTo(48, 0)
    expect(await countFrames({ file: outPath, width: 320, height: 240 })).toBe(48)
    expect(files.filter(isFrameFile)).toEqual([])
    await expect(fs.access(spillDir)).rejects.toThrow()
  })
})
