import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { afterAll, expect, it } from 'vitest'

import { ffmpegPath } from '@/server/media/ffmpeg-path'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'
import { renderFrames } from './helpers/render-frames'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-short-picture-'))
const SIZE = { width: 320, height: 180 }

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

it('holds the last picture of a file whose sound is longer', async () => {
  const file = path.join(root, 'white.mp4')

  const picture = ['-f', 'lavfi', '-i', 'color=c=white:s=320x180:r=24:d=1']

  await promisify(execFile)(ffmpegPath(), [
    ...['-loglevel', 'error', ...picture],
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', file],
  ])

  // The file says 1.25 seconds, because its sound is that long.
  const entry = clip({ durationFrames: 30, sourceDurationSec: 1.25, sourceSize: SIZE })

  const frames = await renderFrames({
    bin: ffmpegPath(),
    project: { ...project([entry]), size: SIZE },
    sources: {
      one: {
        path: file,
        hasAudio: false,
        isMono: false,
        size: SIZE,
        matrix: 'auto',
        hasAlpha: false,
      },
    },
    dir: root,
  })

  const darkest = Math.min(
    ...frames.map((frame) => {
      return frame.area
    }),
  )

  expect(frames).toHaveLength(30)
  expect(darkest).toBeGreaterThan(SIZE.width * SIZE.height * 0.95)
})
