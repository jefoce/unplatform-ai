import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { ExportSource } from '@/core/editor/export-plan'
import type { EditorClip } from '@/core/editor/types'
import { filmFrame } from '@/core/grade/film-time'
import { engineGradeOf, type Grade, GradeSchema } from '@/core/grade/grade'
import { ffmpegPath } from '@/server/media/ffmpeg-path'
import { createGrader } from '@/server/tools/grade/engine/grader.mjs'
import { probeVideo } from '@/server/tools/video/frames'
import { readRawFrames } from '@/server/tools/video/raw-frames'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const ROOT = path.join(os.tmpdir(), `upai-graded-sources-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

const { gradeSources } = await import('@/server/editor/graded-sources')

const run = promisify(execFile)

const SIGNAL = AbortSignal.timeout(60_000)
const SIZE = { width: 320, height: 180 }
const VIDEO = path.join(ROOT, 'clip.mp4')
const PICTURE = path.join(ROOT, 'picture.png')

const FILM = GradeSchema.parse({
  warmth: 30,
  strength: 80,
  grain: 40,
  distortion: 50,
  aberration: 40,
  vignette: 40,
  weave: 40,
  dust: 80,
})

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  await run(ffmpegPath(), [
    ...['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=3'],
    ...['-f', 'lavfi', '-i', 'sine=d=3', '-c:v', 'libx264', '-crf', '4', '-c:a', 'aac'],
    ...['-colorspace', 'bt709', '-y', VIDEO],
  ])

  const background = { r: 200, g: 90, b: 40, alpha: 0.5 }

  await sharp({ create: { ...SIZE, channels: 4, background } }).toFile(PICTURE)
})

async function makeClip(file: string, input: string, args: string[]): Promise<void> {
  await run(ffmpegPath(), [...['-f', 'lavfi', '-i', input, ...args], '-c:v', 'libx264', '-y', file])
}

function sourceOf(file: string): ExportSource {
  const isVideo = file !== PICTURE

  return {
    path: file,
    hasAudio: file === VIDEO,
    isMono: false,
    size: SIZE,
    matrix: 'auto',
    hasAlpha: !isVideo,
  }
}

interface GradeClipParams {
  entry: EditorClip
  file: string
  span?: { fromFrame: number; toFrame: number }
  signal?: AbortSignal
}

async function grade(params: GradeClipParams) {
  const { entry, file, span, signal = SIGNAL } = params
  const dir = path.join(ROOT, randomUUID())
  const sources = { [entry.id]: sourceOf(file) }
  const shares: number[] = []

  await fs.mkdir(dir)

  const result = await gradeSources({
    project: { ...project([entry]), size: SIZE },
    sources,
    dir,
    span,
    hasSound: true,
    signal,
    onProgress: (share) => {
      shares.push(share)
    },
  })

  const [next] = result.clips
  const source = sources[entry.id]

  if (!next || !source) {
    throw new Error('The clip is gone')
  }

  return { clip: next, source, shares }
}

async function framesOf(file: string): Promise<Buffer[]> {
  const meta = await probeVideo(file)
  const frames: Buffer[] = []

  for await (const frame of readRawFrames({ ...meta, sourcePath: file, signal: SIGNAL })) {
    frames.push(Buffer.from(frame))
  }

  return frames
}

function averageGap(left: Uint8Array, right: Uint8Array): number {
  let sum = 0

  for (const [index, value] of left.entries()) {
    sum += Math.abs(value - (right[index] ?? 0))
  }

  return sum / left.length
}

function engineFrame(source: Buffer, settings: Grade, frame: number): Uint8Array {
  const out = new Uint8Array(source.length)

  createGrader({ ...SIZE, channels: 3 }).render({
    source,
    out,
    settings: engineGradeOf(settings),
    frame,
  })

  return out
}

describe('a clip with film and lens effects in an export', () => {
  it('looks like the Grade tool made it, at the same moment of the file', async () => {
    const entry = clip({ grade: FILM, sourceInSec: 1, durationFrames: 24 })
    const { clip: next, source, shares } = await grade({ entry, file: VIDEO })
    const [before, after] = await Promise.all([framesOf(VIDEO), framesOf(source.path)])

    expect(next).toMatchObject({ grade: null, sourceInSec: 0 })
    expect(source.path).not.toBe(VIDEO)
    expect(shares.at(-1)).toBe(1)

    for (const at of [0, 7, 29]) {
      const original = before[30 + at]
      const rendered = after[at]

      if (!original || !rendered) {
        throw new Error('A frame is missing')
      }

      const wanted = engineFrame(original, FILM, filmFrame(1 + at / 30))
      const other = engineFrame(original, FILM, filmFrame(1 + at / 30) + 5)

      // The file stores color at half size, so colored grain never comes back exactly.
      expect(averageGap(rendered, wanted)).toBeLessThan(5)
      expect(averageGap(rendered, wanted)).toBeLessThan(averageGap(rendered, other))
    }
  })

  it('renders only the part a preview needs, also at another speed', async () => {
    const entry = clip({ grade: FILM, sourceInSec: 0.5, durationFrames: 24, speed: 2 })

    const { clip: next, source } = await grade({
      entry,
      file: VIDEO,
      span: { fromFrame: 12, toFrame: 18 },
    })

    // Half a second into the clip is one second later in the file.
    expect(next.sourceInSec).toBeCloseTo(-1, 5)
    expect((await framesOf(source.path)).length).toBeLessThan(20)
  })

  it('keeps the sound in place', async () => {
    const { source } = await grade({
      entry: clip({ grade: FILM, sourceInSec: 1, durationFrames: 24 }),
      file: VIDEO,
    })

    expect(await probeVideo(source.path)).toMatchObject({ hasAudio: true, fps: 30 })
  })

  it('moves the grain of a picture and keeps it see-through', async () => {
    const entry = clip({ kind: 'image', grade: FILM, durationFrames: 72 })
    const { source, clip: next } = await grade({ entry, file: PICTURE })

    const read = async (frame: number) => {
      const file = source.path.replace('%06d', String(frame).padStart(6, '0'))

      return sharp(file).raw().toBuffer({ resolveWithObject: true })
    }

    const [first, second, last] = await Promise.all([read(0), read(1), read(71)])

    expect(next.grade).toBeNull()
    expect(source.listFrom).toBe(0)
    expect(first.info).toMatchObject({ ...SIZE, channels: 4 })
    expect(first.data[3]).toBe(128)
    expect(first.data.equals(second.data)).toBe(false)
    expect(last.data.length).toBe(first.data.length)
  })

  it('writes one file for a picture whose effects stand still', async () => {
    const lens = GradeSchema.parse({ distortion: 60, vignette: 50 })

    const { source } = await grade({
      entry: clip({ kind: 'image', grade: lens, durationFrames: 72 }),
      file: PICTURE,
    })

    expect(source.listFrom).toBeUndefined()
    expect(path.extname(source.path)).toBe('.png')
  })

  it('leaves a clip with colors only to the color table', async () => {
    const colors = GradeSchema.parse({ warmth: 30, fade: 20 })

    const {
      source,
      clip: next,
      shares,
    } = await grade({ entry: clip({ grade: colors }), file: VIDEO })

    expect(source.path).toBe(VIDEO)
    expect(next.grade).toEqual(colors)
    expect(shares).toEqual([])
  })
})

describe('unusual clips and disks', () => {
  it('takes a clip with an odd size, and one a phone stored on its side', async () => {
    const odd = path.join(ROOT, 'odd.mp4')
    const flat = path.join(ROOT, 'flat.mp4')
    const turned = path.join(ROOT, 'turned.mp4')

    await makeClip(odd, 'testsrc=s=321x181:r=24:d=1', ['-pix_fmt', 'yuv444p'])
    // Dark on the left, bright on the right. On its side the bright part is above or below.
    await makeClip(flat, 'color=black:s=160x180:r=24:d=1,pad=320:180:0:0:white', [])

    await run(ffmpegPath(), [
      ...['-display_rotation', '90', '-i', flat, '-c', 'copy', '-y', turned],
    ])

    const entry = clip({ grade: GradeSchema.parse({ vignette: 1 }), durationFrames: 12 })
    const oddFrames = await framesOf((await grade({ entry, file: odd })).source.path)
    const side = await grade({ entry, file: turned })
    const { width, height } = await probeVideo(side.source.path)
    const [frame] = await framesOf(side.source.path)

    const lightAt = (x: number, y: number): number => {
      return frame?.[(y * width + x) * 3] ?? 0
    }

    expect(oddFrames[0]?.length).toBe(321 * 181 * 3)
    expect([width, height]).toEqual([180, 320])
    // A picture read with its sides swapped is stripes, so neighbors in a row would differ.
    expect(Math.abs(lightAt(20, 60) - lightAt(160, 60))).toBeLessThan(10)
    expect(Math.abs(lightAt(90, 60) - lightAt(90, 260))).toBeGreaterThan(150)
  })

  it('moves the film at its own pace in a clip with few frames', async () => {
    const slow = path.join(ROOT, 'slow.mp4')

    await makeClip(slow, 'color=gray:s=320x180:r=12:d=1', [])

    const { source, shares } = await grade({
      entry: clip({ grade: GradeSchema.parse({ grain: 80 }), durationFrames: 24 }),
      file: slow,
    })

    const frames = await framesOf(source.path)

    expect((await probeVideo(source.path)).fps).toBe(24)

    for (let at = 1; at < 20; at += 1) {
      expect(
        averageGap(frames[at] ?? Buffer.alloc(0), frames[at - 1] ?? Buffer.alloc(0)),
      ).toBeGreaterThan(1)
    }

    expect(shares.at(-1)).toBe(1)
  })

  it('counts every clip by its length, whatever its frame rate', async () => {
    const fast = path.join(ROOT, 'fast.mp4')

    await makeClip(fast, 'color=gray:s=320x180:r=60:d=1', [])

    const { shares } = await grade({
      entry: clip({ grade: GradeSchema.parse({ grain: 40 }), durationFrames: 24 }),
      file: fast,
    })

    const half = shares[Math.floor(shares.length / 2)] ?? 0

    expect(half).toBeGreaterThan(0.4)
    expect(half).toBeLessThan(0.6)
    expect(shares.at(-1)).toBe(1)
  })

  it('works on a disk without hard links, and stops when it is cancelled', async () => {
    const entry = clip({ kind: 'image', grade: FILM, durationFrames: 72 })
    const link = vi.spyOn(fs, 'link').mockRejectedValue(new Error('EPERM'))

    try {
      const { source } = await grade({ entry, file: PICTURE })

      await expect(fs.stat(source.path.replace('%06d', '000071'))).resolves.toBeDefined()
    } finally {
      link.mockRestore()
    }

    await expect(grade({ entry, file: PICTURE, signal: AbortSignal.abort() })).rejects.toThrow()
  })
})
