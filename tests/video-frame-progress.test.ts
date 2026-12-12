import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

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

async function writeFrame(file: string): Promise<void> {
  await sharp({
    create: { width: 2, height: 2, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .png()
    .toFile(file)
}

describe('video frame progress', () => {
  it('ends below 100 so the encode and publish steps still move the bar', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'video-frame-progress-'))
    const outputDir = path.join(root, 'out')
    const progress: number[] = []

    await fs.mkdir(outputDir, { recursive: true })

    try {
      const frames = await Promise.all(
        [0, 1, 2].map(async (index) => {
          const file = path.join(root, frameFileName(index))

          await writeFrame(file)

          return file
        }),
      )

      await processFrames({
        frames,
        outputDir,
        mode: MODE,
        signal: new AbortController().signal,
        onProgress: (value) => {
          progress.push(value)

          return Promise.resolve()
        },
      })

      const isIntermediate = progress.every((value) => {
        return value > 0 && value < 100
      })

      expect(progress).toHaveLength(3)
      expect(isIntermediate).toBe(true)
      expect(progress.at(-1)).toBe(80)
    } finally {
      await removeTempDir(root)
    }
  })
})
