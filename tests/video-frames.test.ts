import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { removeTempDir } from '../src/server/fs/temp-dir'
import * as ffmpeg from '../src/server/media/ffmpeg'
import { encodeFrames } from '../src/server/tools/video/encode'
import { extractFrames, probeVideo, videoContainerFor } from '../src/server/tools/video/frames'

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

  it('extracts every frame to a numbered png', async () => {
    const outDir = path.join(root, 'extract')

    const files = await extractFrames({
      sourcePath: FIXTURE,
      outDir,
      signal: new AbortController().signal,
      expectedFrames: 24,
    })

    expect(files).toHaveLength(24)
    expect(files[0]?.endsWith('frame-000000.png')).toBe(true)
    expect(files[23]?.endsWith('frame-000023.png')).toBe(true)
  })

  it('rebuilds the container with copied audio', async () => {
    const framesDir = path.join(root, 'encode')
    const outPath = path.join(root, 'out.mp4')
    const signal = new AbortController().signal

    await extractFrames({ sourcePath: FIXTURE, outDir: framesDir, signal, expectedFrames: 24 })

    await encodeFrames({
      framesDir,
      fps: 24,
      sourcePath: FIXTURE,
      outPath,
      audioCodec: 'aac',
      signal,
    })

    const info = await probeVideo(outPath)

    const rebuilt = await extractFrames({
      sourcePath: outPath,
      outDir: path.join(root, 'rebuilt'),
      signal,
      expectedFrames: 24,
    })

    expect(info.width).toBe(320)
    expect(info.height).toBe(240)
    expect(info.hasAudio).toBe(true)
    expect(rebuilt).toHaveLength(24)
  })

  it('rejects an over-long video before spawning ffmpeg', async () => {
    const spawn = vi.spyOn(ffmpeg, 'runFfmpeg').mockResolvedValue()

    await expect(
      extractFrames({
        sourcePath: FIXTURE,
        outDir: path.join(root, 'too-long'),
        signal: new AbortController().signal,
        expectedFrames: 40_000,
      }),
    ).rejects.toThrow('the limit is 7200')

    expect(spawn).not.toHaveBeenCalled()

    spawn.mockRestore()
  })

  it('keeps h264 containers and rejects an aborted extraction', async () => {
    expect(videoContainerFor('clip.mov')).toBe('mov')
    expect(videoContainerFor('clip.webm')).toBe('mp4')
    expect(videoContainerFor('clip.mkv')).toBe('mp4')

    const controller = new AbortController()

    controller.abort()

    await expect(
      extractFrames({
        sourcePath: FIXTURE,
        outDir: path.join(root, 'aborted'),
        signal: controller.signal,
        expectedFrames: 24,
      }),
    ).rejects.toThrow('Tool cancelled')
  })
})
