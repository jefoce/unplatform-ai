import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { afterAll, beforeAll, expect, it } from 'vitest'

import { type Grade, GradeSchema } from '@/core/grade/grade'
import { ffmpegPath } from '@/server/media/ffmpeg-path'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'
import { renderFrames } from './helpers/render-frames'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-special-videos-'))

process.env.STORAGE_ROOT = root

const { gradeSources } = await import('@/server/editor/graded-sources')

const SIZE = { width: 320, height: 180 }
const CLEAR = path.join(root, 'clear.mov')
const HDR = path.join(root, 'hdr.mp4')

/** Light of the first exported frame, 0 to 1. */
async function brightness(file: string, grade: Grade | null): Promise<number> {
  const dir = path.join(root, randomUUID())
  const entry = clip({ grade, durationFrames: 12 })

  const sources = {
    [entry.id]: {
      path: file,
      hasAudio: false,
      isMono: false,
      size: SIZE,
      matrix: 'auto',
      hasAlpha: false,
    },
  }

  await fs.mkdir(dir)

  const graded = await gradeSources({
    project: { ...project([entry]), size: SIZE },
    sources,
    dir,
    hasSound: false,
    signal: AbortSignal.timeout(60_000),
  })

  const [first] = await renderFrames({ bin: ffmpegPath(), project: graded, sources, dir })

  return (first?.area ?? 0) / (SIZE.width * SIZE.height)
}

beforeAll(async () => {
  const run = promisify(execFile)

  await run(ffmpegPath(), [
    ...['-f', 'lavfi', '-i', 'color=0x40C080@0.5:s=320x180:r=24:d=1,format=yuva444p10le'],
    ...['-c:v', 'prores_ks', '-profile:v', '4444', '-y', CLEAR],
  ])

  await run(ffmpegPath(), [
    ...['-f', 'lavfi', '-i', 'color=0x40C080:s=320x180:r=24:d=1', '-c:v', 'libx264'],
    ...['-color_primaries', 'bt2020', '-color_trc', 'smpte2084', '-colorspace', 'bt2020nc'],
    ...['-y', HDR],
  ])
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

// The timeline has no transparent video and no HDR of its own, with or without film effects.
it.each([
  ['transparent', CLEAR],
  ['HDR', HDR],
])('exports a %s video as bright with film effects as without', async (_name, file) => {
  const plain = await brightness(file, null)
  const film = await brightness(file, GradeSchema.parse({ vignette: 1 }))

  expect(plain).toBeGreaterThan(0.2)
  expect(Math.abs(plain - film)).toBeLessThan(0.02)
})
