import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SMALL_CLIP_COLOR } from './helpers/video-color'

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-video-rejection-'))
})

afterEach(async () => {
  vi.unstubAllEnvs()
  vi.resetModules()
  await fs.rm(dir, { recursive: true, force: true })
})

describe('raw encoder failure', () => {
  it.skipIf(process.platform === 'win32')('settles without an unhandled rejection', async () => {
    const bin = path.join(dir, 'ffmpeg')

    await fs.writeFile(
      bin,
      '#!/usr/bin/env node\nprocess.stderr.write("Unknown input format: rawvideo\\n")\nprocess.exit(1)\n',
      { mode: 0o755 },
    )

    vi.resetModules()
    vi.stubEnv('FFMPEG_PATH', bin)

    const { openRawEncoder } = await import('@/server/tools/video/raw-frames')
    const rejections: unknown[] = []

    const onRejection = (reason: unknown) => {
      rejections.push(reason)
    }

    process.on('unhandledRejection', onRejection)

    try {
      const encoder = openRawEncoder({
        outPath: path.join(dir, 'out.mp4'),
        sourcePath: path.join(dir, 'source.mp4'),
        width: 2,
        height: 2,
        fps: 24,
        audioCodec: null,
        color: SMALL_CLIP_COLOR,
        signal: new AbortController().signal,
      })

      // The child fails while the caller still streams frames.
      await new Promise((resolve) => {
        setTimeout(resolve, 300)
      })

      await expect(encoder.close()).rejects.toThrow('ffmpeg encode failed')

      await new Promise((resolve) => {
        setImmediate(resolve)
      })

      expect(rejections).toEqual([])
    } finally {
      process.off('unhandledRejection', onRejection)
    }
  })
})
