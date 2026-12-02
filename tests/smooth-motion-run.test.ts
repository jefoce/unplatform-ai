import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { FFMPEG_TIMEOUTS } from '../src/core/constants'
import { smoothModeRules, smoothOutputFps } from '../src/core/tools/smooth-motion-rules'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-smooth-run-'))

process.env.STORAGE_ROOT = root

const ffmpeg = await import('../src/server/media/ffmpeg')
const encode = await import('../src/server/tools/video/encode')
const frames = await import('../src/server/tools/video/frames')
const smooth = await import('../src/server/tools/smooth-motion/smooth-frames')
const mock = await import('../src/server/tools/smooth-motion/mock')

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

    const extracted = await frames.extractFrames({
      sourcePath: source,
      outDir: path.join(root, 'frames'),
      signal,
      expectedFrames: 10,
    })

    expect(extracted).toHaveLength(10)

    for (const mode of ['2x', '4x', 'slow'] as const) {
      const rules = smoothModeRules(mode)
      const outDir = path.join(root, `out-${mode}`)
      const outPath = path.join(root, `${mode}.mp4`)

      await smooth.smoothFrames({
        frames: extracted,
        outDir,
        engine: mock.mockRifeEngine,
        mode,
        signal,
      })

      const produced = await fs.readdir(outDir)

      expect(produced, mode).toHaveLength(10 * rules.factor)

      await encode.encodeFrames({
        framesDir: outDir,
        fps: smoothOutputFps(info.fps, mode),
        sourcePath: source,
        outPath,
        audioCodec: info.audioCodec,
        signal,
        shouldKeepAudio: rules.isAudioKept,
      })

      const outInfo = await frames.probeVideo(outPath)

      expect(outInfo.fps, mode).toBeCloseTo(smoothOutputFps(info.fps, mode), 0)
      expect(outInfo.hasAudio, mode).toBe(rules.isAudioKept)
    }
  })
})
