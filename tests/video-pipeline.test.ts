import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { etaSecondsOf } from '../src/core/progress'
import { removeTempDir } from '../src/server/fs/temp-dir'
import { frameFileName } from '../src/server/tools/video/frames'
import { type FrameMode, processFrames } from '../src/server/tools/video/pipeline'

const MODE: FrameMode = {
  isMock: true,
  mattingMock: false,
  isUpscale: true,
  isMatting: false,
  scale: 2,
  edge: 'soft',
  tilePlan: null,
  tileSize: 0,
  upscaleExecutor: null,
  mattingExecutor: null,
}

describe('etaSecondsOf', () => {
  it('extrapolates the remaining frames from the rate so far', () => {
    expect(etaSecondsOf({ done: 10, total: 40, elapsedMs: 5000 })).toBe(15)
  })

  it('returns null before the first frame', () => {
    expect(etaSecondsOf({ done: 0, total: 40, elapsedMs: 5000 })).toBeNull()
  })

  it('returns null on the last frame', () => {
    expect(etaSecondsOf({ done: 40, total: 40, elapsedMs: 5000 })).toBeNull()
  })

  it('returns null without elapsed time', () => {
    expect(etaSecondsOf({ done: 10, total: 40, elapsedMs: 0 })).toBeNull()
  })
})

describe('processFrames progress', () => {
  it('carries an ETA beside every percent', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'video-pipeline-'))
    const outputDir = path.join(root, 'out')
    const etas: (number | null)[] = []

    await fs.mkdir(outputDir, { recursive: true })

    try {
      const file = path.join(root, frameFileName(0))

      await sharp({
        create: { width: 2, height: 2, channels: 3, background: { r: 0, g: 0, b: 0 } },
      })
        .png()
        .toFile(file)

      await processFrames({
        frames: [file],
        outputDir,
        mode: MODE,
        signal: new AbortController().signal,
        onProgress: (value, etaSeconds) => {
          expect(value).toBe(80)
          etas.push(etaSeconds)

          return Promise.resolve()
        },
      })

      expect(etas).toHaveLength(1)

      const isEtaValid = etas.every((eta) => {
        return eta === null || Number.isFinite(eta)
      })

      expect(isEtaValid).toBe(true)
    } finally {
      await removeTempDir(root)
    }
  })
})
