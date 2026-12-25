import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { afterAll, describe, expect, it } from 'vitest'

import { ffmpegPath } from '../src/server/media/ffmpeg-path'
import { videoColorOf } from '../src/server/tools/video/color'
import { probeVideo } from '../src/server/tools/video/frames'
import { openRawEncoder, readRawFrames } from '../src/server/tools/video/raw-frames'

const run = promisify(execFile)

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-video-color-'))

const FRAMES = 3

// One flat colour, written as raw YUV so the source has no conversion of its own.
const YUV: readonly [number, number, number] = [120, 90, 170]

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function streamLine(tags: string): string {
  return `Stream #0:0: Video: h264 (High) (avc1 / 0x31637661), yuv420p${tags}, 1280x720, 24 fps`
}

describe('videoColorOf', () => {
  it.each([
    ['(tv, bt709, progressive)', 'bt709', true],
    ['(tv, bt709/unknown/unknown)', 'bt709', true],
    ['(tv, smpte170m, progressive)', 'bt601', true],
    ['(pc, bt470bg/bt709/bt709)', 'bt601', true],
    ['(tv, bt2020nc/bt2020/smpte2084, progressive)', 'bt709', true],
    ['(progressive)', 'bt709', false],
    ['(tv, progressive)', 'bt709', false],
    ['(tv, unknown/bt709/bt709)', 'bt709', false],
    ['', 'bt709', false],
  ])('reads %s', (tags, matrix, isTagged) => {
    expect(videoColorOf({ videoLine: streamLine(tags), width: 1280, height: 720 })).toEqual({
      matrix,
      isTagged,
    })
  })

  it('reads a small untagged clip as BT.601', () => {
    expect(videoColorOf({ videoLine: streamLine(''), width: 854, height: 480 }).matrix).toBe(
      'bt601',
    )
  })
})

interface ClipParams {
  name: string
  width: number
  height: number
  tag: string | null
}

async function writeClip(params: ClipParams): Promise<string> {
  const { name, width, height, tag } = params
  const raw = path.join(root, `${name}.yuv`)
  const file = path.join(root, `${name}.mp4`)
  const luma = width * height

  const frame = Buffer.concat([
    Buffer.alloc(luma, YUV[0]),
    Buffer.alloc(luma / 4, YUV[1]),
    Buffer.alloc(luma / 4, YUV[2]),
  ])

  await fs.writeFile(
    raw,
    Buffer.concat(
      Array.from({ length: FRAMES }, () => {
        return frame
      }),
    ),
  )

  const tags = tag === null ? [] : ['-colorspace', tag, '-color_primaries', tag, '-color_trc', tag]
  const input = ['-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${width}x${height}`, '-r', '24']

  await run(ffmpegPath(), [
    ...input,
    '-i',
    raw,
    '-c:v',
    'libx264',
    '-crf',
    '1',
    ...tags,
    '-y',
    file,
  ])

  return file
}

/** Average of each stored plane of the first frame, with no conversion. */
async function planesOf(file: string, width: number, height: number): Promise<number[]> {
  const out = `${file}.first.yuv`

  await run(ffmpegPath(), [
    ...['-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-y', out],
  ])

  const bytes = await fs.readFile(out)
  const luma = width * height

  return [luma / 2, luma + luma / 8, luma + luma / 4 + luma / 8].map((index) => {
    return bytes[index] ?? 0
  })
}

async function roundTrip(source: string): Promise<string> {
  const meta = await probeVideo(source)
  const outPath = `${source}.out.mp4`
  const signal = AbortSignal.timeout(60_000)
  const encoder = openRawEncoder({ ...meta, outPath, sourcePath: source, signal })

  for await (const frame of readRawFrames({ ...meta, sourcePath: source, signal })) {
    await encoder.write(frame)
  }

  await encoder.close()

  return outPath
}

describe('raw video round trip', () => {
  it.each([
    { name: 'hd-tagged', width: 1280, height: 720, tag: 'bt709', matrix: 'bt709' },
    { name: 'hd-untagged', width: 1280, height: 720, tag: null, matrix: 'bt709' },
    { name: 'sd-tagged', width: 640, height: 480, tag: 'smpte170m', matrix: 'bt601' },
    { name: 'sd-untagged', width: 640, height: 480, tag: null, matrix: 'bt601' },
  ])('keeps the stored colour of $name', async ({ name, width, height, tag, matrix }) => {
    const source = await writeClip({ name, width, height, tag })
    const before = await planesOf(source, width, height)
    const out = await roundTrip(source)
    const after = await planesOf(out, width, height)

    for (const [index, value] of after.entries()) {
      expect(Math.abs(value - (before[index] ?? 0))).toBeLessThanOrEqual(1)
    }

    expect((await probeVideo(out)).color).toEqual({ matrix, isTagged: true })
  })
})
