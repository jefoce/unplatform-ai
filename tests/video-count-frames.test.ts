import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { afterAll, beforeAll, expect, it } from 'vitest'

import { ffmpegPath } from '@/server/media/ffmpeg-path'
import { countFrames } from '@/server/tools/video/count-frames'
import { expectedFrameCount, probeVideo } from '@/server/tools/video/frames'
import { readRawFrames } from '@/server/tools/video/raw-frames'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-count-frames-'))

function fileOf(name: string): string {
  return path.join(root, name)
}

function ffmpeg(args: string[]): Promise<unknown> {
  return promisify(execFile)(ffmpegPath(), ['-loglevel', 'error', '-y', ...args])
}

async function countsOf(name: string) {
  const sourcePath = fileOf(name)
  const meta = await probeVideo(sourcePath)
  let decoded = 0

  for await (const _frame of readRawFrames({
    ...meta,
    sourcePath,
    signal: AbortSignal.timeout(30_000),
  })) {
    decoded += 1
  }

  return {
    counted: await countFrames(sourcePath, meta),
    estimate: expectedFrameCount(meta),
    decoded,
  }
}

beforeAll(async () => {
  const picture = ['-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=24:d=4']
  const sound = ['-f', 'lavfi', '-i', 'sine=d=6']

  await ffmpeg([...picture, '-c:v', 'libx264', fileOf('plain.mp4')])
  await ffmpeg([...picture, ...sound, '-c:v', 'libx264', '-g', '48', fileOf('long-sound.mp4')])
  await ffmpeg(['-ss', '1.3', '-i', fileOf('long-sound.mp4'), '-c', 'copy', fileOf('trimmed.mp4')])

  await ffmpeg([
    ...['-i', fileOf('plain.mp4'), '-vf', "select='not(mod(n,3))'", '-fps_mode', 'vfr'],
    fileOf('uneven.mp4'),
  ])

  await ffmpeg(['-i', fileOf('long-sound.mp4'), '-c', 'copy', fileOf('whole.mov')])
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

it.each(['plain.mp4', 'long-sound.mp4', 'trimmed.mp4', 'uneven.mp4', 'whole.mov'])(
  'counts the frames %s really has',
  async (name) => {
    const { counted, decoded } = await countsOf(name)

    expect(Math.abs(counted - decoded)).toBeLessThanOrEqual(1)
  },
)

it('does not take the length of the sound for the picture', async () => {
  expect(await countsOf('long-sound.mp4')).toEqual({ counted: 96, estimate: 144, decoded: 96 })
})

it('still expects the claimed length of a file that breaks off', async () => {
  const claimed = await probeVideo(fileOf('plain.mp4'))
  const count = await countFrames(fileOf('plain.mp4'), { ...claimed, durationSec: 10 })

  expect(count).toBe(240)
})
