import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type * as DepthVideoModule from '@/server/tools/depth/video'
import type * as FramesModule from '@/server/tools/video/frames'
import type * as RawFramesModule from '@/server/tools/video/raw-frames'

import { SMALL_CLIP_COLOR } from './helpers/video-color'

const ROOT = path.join(os.tmpdir(), `depth-video-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const FIXTURE = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

process.env.STORAGE_ROOT = ROOT
process.env.VIDEO_TOOL_MOCK = '1'

let runDepthVideo: typeof DepthVideoModule.runDepthVideo
let probeVideo: typeof FramesModule.probeVideo
let readRawFrames: typeof RawFramesModule.readRawFrames

beforeAll(async () => {
  runDepthVideo = (await import('@/server/tools/depth/video')).runDepthVideo
  probeVideo = (await import('@/server/tools/video/frames')).probeVideo
  readRawFrames = (await import('@/server/tools/video/raw-frames')).readRawFrames
})

afterAll(async () => {
  delete process.env.VIDEO_TOOL_MOCK

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

interface FirstFrameParams {
  file: string
  width: number
  height: number
}

async function firstFrame(params: FirstFrameParams): Promise<Buffer> {
  const { file, width, height } = params
  const controller = new AbortController()

  for await (const frame of readRawFrames({
    sourcePath: file,
    width,
    height,
    color: SMALL_CLIP_COLOR,
    signal: controller.signal,
  })) {
    return frame
  }

  throw new Error('The depth video has no frame')
}

describe('depth video', () => {
  it('writes a grayscale mp4 with no audio at the source size', async () => {
    const source = await probeVideo(FIXTURE)

    const output = await runDepthVideo({
      id: randomUUID(),
      runId: randomUUID(),
      sourcePath: FIXTURE,
      inputs: { invert: false, detail: 'standard' },
      signal: new AbortController().signal,
    })

    if (!('file' in output)) {
      throw new Error('The depth video runner returned bytes')
    }

    const info = await probeVideo(output.file)
    const frame = await firstFrame({ file: output.file, width: info.width, height: info.height })
    const pixel = (4 * info.width + 4) * 3
    const red = frame[pixel] ?? -1
    const green = frame[pixel + 1] ?? -2
    const blue = frame[pixel + 2] ?? -3

    expect(info.width).toBe(source.width)
    expect(info.height).toBe(source.height)
    expect(info.fps).toBe(source.fps)
    expect(info.durationSec).toBeCloseTo(source.durationSec, 1)
    expect(info.hasAudio).toBe(false)
    expect(Math.abs(red - green)).toBeLessThanOrEqual(3)
    expect(Math.abs(green - blue)).toBeLessThanOrEqual(3)
  })
})
