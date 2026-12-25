import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { afterAll, beforeAll, expect, it } from 'vitest'

import { ffmpegPath } from '@/server/media/ffmpeg-path'
import { expectedFrameCount, probeVideo } from '@/server/tools/video/frames'
import { openRawEncoder, readRawFrames } from '@/server/tools/video/raw-frames'
import { scheduleVideo } from '@/server/tools/video/video-schedule'

const signal = AbortSignal.timeout(60_000)
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-video-schedule-'))

function fileOf(name: string): string {
  return path.join(root, name)
}

function ffmpeg(args: string[]): Promise<unknown> {
  return promisify(execFile)(ffmpegPath(), ['-loglevel', 'error', '-y', ...args])
}

/** Brightness of every frame a tool gets, 0 to 255. */
async function lightOf(name: string, fps: number): Promise<number[]> {
  const meta = await probeVideo(fileOf(name))
  const light: number[] = []

  for await (const frame of readRawFrames({ ...meta, fps, sourcePath: fileOf(name), signal })) {
    light.push(frame[0] ?? 0)
  }

  return light
}

/** First moment of the picture that is white. */
async function flashSec(name: string, fps: number): Promise<number> {
  const light = await lightOf(name, fps)

  return (
    light.findIndex((value) => {
      return value > 128
    }) / fps
  )
}

beforeAll(async () => {
  const picture = ['-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=24:d=4']
  const sound = ['-f', 'lavfi', '-i', 'sine=d=6']

  await ffmpeg([...picture, '-c:v', 'libx264', fileOf('plain.mp4')])
  await ffmpeg(['-i', fileOf('plain.mp4'), '-c', 'copy', fileOf('long.mkv')])
  await ffmpeg([...picture, ...sound, '-c:v', 'libx264', '-g', '48', fileOf('long-sound.mp4')])
  await ffmpeg(['-ss', '1.3', '-i', fileOf('long-sound.mp4'), '-c', 'copy', fileOf('trimmed.mp4')])

  await ffmpeg([
    ...['-i', fileOf('plain.mp4'), '-vf', "select='not(mod(n,3))'", '-fps_mode', 'vfr'],
    fileOf('uneven.mp4'),
  ])

  await ffmpeg(['-i', fileOf('long-sound.mp4'), '-c', 'copy', fileOf('whole.mov')])
  await ffmpeg([...picture, '-c:v', 'libx264', '-bf', '0', fileOf('simple.mp4')])

  for (const [name, start] of [
    ['two-less.mp4', '0.05'],
    ['three-less.mp4', '0.1'],
    ['four-less.mp4', '0.15'],
  ] as const) {
    await ffmpeg(['-ss', start, '-i', fileOf('simple.mp4'), '-c', 'copy', fileOf(name)])
  }

  // 24 pictures a second, then 8. The picture turns white at three seconds.
  const turning = "color=black:s=160x90:r=24:d=4,drawbox=c=white:t=fill:enable='gte(t,3)'"
  const uneven = "select='lt(t,2)+not(mod(n,3))'"

  await ffmpeg([
    ...['-f', 'lavfi', '-i', turning, '-f', 'lavfi', '-i', 'sine=d=4', '-vf', uneven],
    ...['-fps_mode', 'vfr', '-c:v', 'libx264', fileOf('slowing.mp4')],
  ])

  await ffmpeg(['-i', fileOf('slowing.mp4'), '-c', 'copy', fileOf('slowing.mkv')])
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

const FILES = [
  'plain.mp4',
  'long-sound.mp4',
  'trimmed.mp4',
  'two-less.mp4',
  'three-less.mp4',
  'four-less.mp4',
  'uneven.mp4',
  'whole.mov',
  'slowing.mp4',
  'slowing.mkv',
]

it.each(FILES)('counts exactly the frames a tool gets from %s', async (name) => {
  const { meta, totalFrames } = await scheduleVideo(fileOf(name))

  expect(await lightOf(name, meta.fps)).toHaveLength(totalFrames)
})

it('does not take the length of the sound for the picture', async () => {
  const { totalFrames } = await scheduleVideo(fileOf('long-sound.mp4'))

  expect(totalFrames).toBe(96)
  expect(expectedFrameCount(await probeVideo(fileOf('long-sound.mp4')))).toBe(144)
})

it('keeps the rate of an even video, with all its digits', async () => {
  const film = fileOf('film.mp4')

  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=24000/1001:d=2', film])

  expect((await scheduleVideo(film)).meta.fps).toBeCloseTo(24_000 / 1001, 6)
  expect((await scheduleVideo(fileOf('plain.mp4'))).meta.fps).toBe(24)
})

it.each(['slowing.mp4', 'slowing.mkv'])(
  'keeps the moments of %s next to its sound',
  async (name) => {
    const { meta } = await scheduleVideo(fileOf(name))
    const out = `out-${name}.mp4`

    const encoder = openRawEncoder({
      ...meta,
      sourcePath: fileOf(name),
      outPath: fileOf(out),
      signal,
    })

    for await (const frame of readRawFrames({ ...meta, sourcePath: fileOf(name), signal })) {
      await encoder.write(frame)
    }

    await encoder.close()

    const result = await probeVideo(fileOf(out))

    expect(Math.abs((await flashSec(out, meta.fps)) - 3)).toBeLessThanOrEqual(1 / meta.fps + 0.001)
    expect(result.durationSec).toBeCloseTo(4, 0)
  },
)

it('expects the claimed length of a file that breaks off', async () => {
  const whole = await fs.readFile(fileOf('long.mkv'))

  await fs.writeFile(fileOf('broken.mkv'), whole.subarray(0, Math.round(whole.length * 0.4)))

  const { meta, totalFrames } = await scheduleVideo(fileOf('broken.mkv'))

  expect(totalFrames).toBe(96)
  expect((await lightOf('broken.mkv', meta.fps)).length).toBeLessThan(80)
})
