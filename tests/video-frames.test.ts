import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { VIDEO_FRAME_WINDOW } from '../src/core/constants'
import { removeTempDir } from '../src/server/fs/temp-dir'
import { assertFrameLimit, probeVideo, videoContainerFor } from '../src/server/tools/video/frames'
import { readRawFrames } from '../src/server/tools/video/raw-frames'
import { SMALL_CLIP_COLOR } from './helpers/video-color'

const FIXTURE = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

let root = ''

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'video-frames-'))
})

afterAll(async () => {
  await removeTempDir(root)
})

describe('video frames', () => {
  it('reads the fixture stream facts', async () => {
    const info = await probeVideo(FIXTURE)

    expect(info.width).toBe(320)
    expect(info.height).toBe(240)
    expect(info.fps).toBe(24)
    expect(info.hasAudio).toBe(true)
    expect(info.audioCodec).toBe('aac')
    expect(info.durationSec).toBeCloseTo(1, 1)
  })

  it('decodes every frame as raw rgb24', async () => {
    const info = await probeVideo(FIXTURE)
    const frames: Buffer[] = []

    for await (const frame of readRawFrames({
      sourcePath: FIXTURE,
      width: info.width,
      height: info.height,
      color: SMALL_CLIP_COLOR,
      signal: AbortSignal.timeout(60_000),
    })) {
      frames.push(frame)
    }

    expect(frames).toHaveLength(24)
    expect(frames[0]).toHaveLength(info.width * info.height * 3)
  })

  it('reuses no more than the video frame window', async () => {
    const info = await probeVideo(FIXTURE)
    const buffers = new Set<ArrayBufferLike>()
    let count = 0

    for await (const frame of readRawFrames({
      sourcePath: FIXTURE,
      width: info.width,
      height: info.height,
      color: SMALL_CLIP_COLOR,
      signal: AbortSignal.timeout(60_000),
    })) {
      buffers.add(frame.buffer)
      count += 1

      if (count > VIDEO_FRAME_WINDOW) {
        break
      }
    }

    expect(count).toBe(VIDEO_FRAME_WINDOW + 1)
    expect(buffers.size).toBeLessThanOrEqual(VIDEO_FRAME_WINDOW)
  })

  it('rejects an over-long video before spawning ffmpeg', () => {
    expect(() => {
      assertFrameLimit(40_000)
    }).toThrow('the limit is 7200')
  })

  it('keeps h264 containers', () => {
    expect(videoContainerFor('clip.mov')).toBe('mov')
    expect(videoContainerFor('clip.webm')).toBe('mp4')
    expect(videoContainerFor('clip.mkv')).toBe('mp4')
  })
})
