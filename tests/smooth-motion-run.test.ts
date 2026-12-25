import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'

import { FFMPEG_TIMEOUTS } from '../src/core/constants'
import { smoothModeRules, smoothOutputFps } from '../src/core/tools/smooth-motion-rules'
import { SMALL_CLIP_COLOR } from './helpers/video-color'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-smooth-run-'))

process.env.STORAGE_ROOT = root

const ffmpeg = await import('../src/server/media/ffmpeg')
const frames = await import('../src/server/tools/video/frames')
const mock = await import('../src/server/tools/smooth-motion/mock')
const smoothFiles = await import('../src/server/tools/smooth-motion/smooth-frames')
const stream = await import('../src/server/tools/smooth-motion/stream')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

async function fixtureVideo(): Promise<string> {
  const file = path.join(root, 'source.mp4')

  await ffmpeg.runFfmpeg({
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=96x64:rate=24',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440',
      '-frames:v',
      '10',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-shortest',
      '-y',
      file,
    ],
    timeoutMs: FFMPEG_TIMEOUTS.mock,
  })

  return file
}

describe('smooth motion frames', () => {
  it('produces the row frame count, fps and audio', async () => {
    const source = await fixtureVideo()
    const info = await frames.probeVideo(source)
    const signal = AbortSignal.timeout(60_000)

    expect(info.fps).toBe(24)

    for (const mode of ['2x', '4x', 'slow'] as const) {
      const rules = smoothModeRules(mode)
      const outPath = path.join(root, `${mode}.mp4`)
      const fps = smoothOutputFps(info.fps, mode)

      await stream.runRawSmoothMotion({
        sourcePath: source,
        outPath,
        width: info.width,
        height: info.height,
        fps,
        sourceFps: 24,
        audioCodec: info.audioCodec,
        shouldKeepAudio: rules.isAudioKept,
        mode,
        engine: mock.mockRifeEngine,
        totalFrames: 10,
        budgetBytes: 1024 ** 3,
        spillDir: path.join(root, `spill-${mode}`),
        color: SMALL_CLIP_COLOR,
        signal,
      })

      const outInfo = await frames.probeVideo(outPath)

      expect(outInfo.fps, mode).toBeCloseTo(fps, 0)
      expect(outInfo.hasAudio, mode).toBe(rules.isAudioKept)
      expect(outInfo.durationSec, mode).toBeCloseTo((10 * rules.factor) / fps, 1)
    }
  })

  it('keeps the png frame loop the engine smoke calls', async () => {
    const inDir = path.join(root, 'legacy-in')
    const outDir = path.join(root, 'legacy-out')
    const first = path.join(inDir, 'frame-000000.png')
    const second = path.join(inDir, 'frame-000001.png')

    await fs.mkdir(inDir, { recursive: true })

    await sharp({ create: { width: 4, height: 4, channels: 3, background: '#102030' } })
      .png()
      .toFile(first)

    await sharp({ create: { width: 4, height: 4, channels: 3, background: '#d0e0f0' } })
      .png()
      .toFile(second)

    const count = await smoothFiles.smoothFrames({
      frames: [first, second],
      outDir,
      mode: '2x',
      engine: mock.mockRifeEngine,
      signal: new AbortController().signal,
    })

    const written = (await fs.readdir(outDir)).filter((name) => {
      return name.endsWith('.png')
    })

    expect(count).toBe(4)
    expect(written).toHaveLength(4)
  })
})
