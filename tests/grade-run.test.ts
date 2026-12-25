import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'

import { engineGradeOf, GradeSchema, NEUTRAL_GRADE } from '../src/core/grade/grade'
import { ffmpegPath } from '../src/server/media/ffmpeg-path'
import { runGradeImage } from '../src/server/tools/grade/image'
import { runGradeVideo } from '../src/server/tools/grade/video'
import { probeVideo } from '../src/server/tools/video/frames'
import { readRawFrames } from '../src/server/tools/video/raw-frames'

const run = promisify(execFile)

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-grade-run-'))

const SIGNAL = AbortSignal.timeout(60_000)

const WARM = engineGradeOf(GradeSchema.parse({ warmth: 80, grain: 40 }))

const RUN_ID = '00000000-0000-4000-8000-000000000501'

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

async function writePicture(name: string, channels: 3 | 4): Promise<string> {
  const file = path.join(root, name)
  const background = { r: 128, g: 128, b: 128, alpha: 0.5 }

  await sharp({ create: { width: 64, height: 48, channels, background } }).toFile(file)

  return file
}

describe('grade a picture', () => {
  it('keeps the size and format and moves the color', async () => {
    const sourcePath = await writePicture('plain.png', 3)
    const output = await runGradeImage({ sourcePath, settings: WARM, signal: SIGNAL })
    const { channels } = await sharp(output.data).stats()

    expect(output).toMatchObject({ kind: 'image', ext: 'png', width: 64, height: 48 })
    expect(channels[0]?.mean).toBeGreaterThan((channels[2]?.mean ?? 0) + 10)
  })

  it('keeps transparency', async () => {
    const sourcePath = await writePicture('clear.webp', 4)
    const output = await runGradeImage({ sourcePath, settings: WARM, signal: SIGNAL })

    expect(output).toMatchObject({ ext: 'webp', hasAlpha: true })
    expect((await sharp(output.data).stats()).isOpaque).toBe(false)
  })

  it('names the reason when the file is not a picture', async () => {
    const sourcePath = path.join(root, 'broken.png')

    await fs.writeFile(sourcePath, 'nope')

    await expect(runGradeImage({ sourcePath, settings: WARM, signal: SIGNAL })).rejects.toThrow(
      /unsupported image/iu,
    )
  })

  it('stops when the run is cancelled', async () => {
    const controller = new AbortController()

    controller.abort()

    await expect(
      runGradeImage({ sourcePath: 'none', settings: WARM, signal: controller.signal }),
    ).rejects.toThrow()
  })
})

async function writeClip(): Promise<string> {
  const file = path.join(root, 'clip.mp4')
  const video = ['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=24:d=1']
  const audio = ['-f', 'lavfi', '-i', 'sine=d=1']

  await run(ffmpegPath(), [...video, ...audio, '-c:v', 'libx264', '-c:a', 'aac', '-y', file])

  return file
}

describe('grade a clip', () => {
  it('keeps frames, length and audio, and orders frames across its workers', async () => {
    const sourcePath = await writeClip()
    const settings = engineGradeOf(NEUTRAL_GRADE)
    const params = { id: RUN_ID, runId: RUN_ID, sourcePath, signal: SIGNAL }
    const output = await runGradeVideo({ ...params, settings })

    if (!('file' in output)) {
      throw new Error('A graded clip is a file')
    }

    const [before, after] = await Promise.all([probeVideo(sourcePath), probeVideo(output.file)])

    expect(after).toMatchObject({ width: 320, height: 240, fps: 24, hasAudio: true })
    expect(after.durationSec).toBeCloseTo(before.durationSec, 1)

    const source = readRawFrames({ ...before, sourcePath, signal: SIGNAL })
    const graded = readRawFrames({ ...after, sourcePath: output.file, signal: SIGNAL })
    let frames = 0

    for await (const frame of source) {
      const next = await graded.next()
      const other = next.value as Buffer
      let sum = 0

      for (let index = 0; index < frame.length; index += 97) {
        sum += Math.abs((frame[index] ?? 0) - (other[index] ?? 0))
      }

      // A swapped frame differs far more, because the test picture moves.
      expect(sum / (frame.length / 97)).toBeLessThan(4)
      frames += 1
    }

    expect(frames).toBe(24)
    await fs.rm(output.file, { force: true })
  })

  it('takes an odd size and a clip stored on its side', async () => {
    const odd = path.join(root, 'odd.mp4')
    const turned = path.join(root, 'turned.mp4')
    const settings = engineGradeOf(GradeSchema.parse({ warmth: 20 }))
    const input = ['-f', 'lavfi', '-i', 'testsrc=s=321x181:r=12:d=1', '-pix_fmt', 'yuv444p']

    await run(ffmpegPath(), [...input, '-c:v', 'libx264', '-y', odd])
    await run(ffmpegPath(), ['-display_rotation', '90', '-i', odd, '-c', 'copy', '-y', turned])

    for (const [sourcePath, width, height] of [
      [odd, 320, 180],
      [turned, 180, 320],
    ] as const) {
      const params = { id: RUN_ID, runId: RUN_ID, sourcePath, signal: SIGNAL }
      const output = await runGradeVideo({ ...params, settings })

      if (!('file' in output)) {
        throw new Error('A graded clip is a file')
      }

      expect(output).toMatchObject({ width, height })
      expect(await probeVideo(output.file)).toMatchObject({ width, height })
      await fs.rm(output.file, { force: true })
    }
  })
})
