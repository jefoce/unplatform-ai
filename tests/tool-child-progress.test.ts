import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { MAX_IMAGE_PIXELS } from '@/core/constants'
import { restoreImageJob } from '@/server/tools/restore/engine'
import { runUpscaleImageJob } from '@/server/tools/upscale/image-job.mjs'

const ROOT = path.join(os.tmpdir(), `upai-tool-progress-${process.pid}-${Date.now()}`)

let source = ''

interface ProgressCall {
  id: number
  percent: number
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  const png = await sharp({ create: { width: 16, height: 8, channels: 3, background: '#336699' } })
    .png()
    .toBuffer()

  source = path.join(ROOT, 'source.png')
  await fs.writeFile(source, png)
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('upscale child progress', () => {
  it('reports done tiles over the plan total', async () => {
    const calls: ProgressCall[] = []

    const core = {
      progress(id: number, percent: number): void {
        calls.push({ id, percent })
      },
    }

    await runUpscaleImageJob(
      core as never,
      {
        id: 7,
        sourcePath: source,
        scale: 2,
        tileSize: 8,
        overlap: 0,
        maxImagePixels: MAX_IMAGE_PIXELS,
        mock: true,
      },
      null,
    )

    expect(calls).toEqual([
      { id: 7, percent: 50 },
      { id: 7, percent: 100 },
    ])
  })
})

describe('restore child progress', () => {
  it('forwards the child percent through the image job', async () => {
    const calls: number[] = []

    const executor = {
      async runImageJob(job: { onProgress?: (percent: number) => void }) {
        job.onProgress?.(30)
        job.onProgress?.(70)

        return {
          data: new ArrayBuffer(0),
          width: 8,
          height: 8,
          ext: 'png',
          hasAlpha: false,
          isNoFaces: false,
          isGray: false,
        }
      },
    }

    await restoreImageJob({
      sourceFile: source,
      kind: 'denoise',
      executor,
      hasAlpha: false,
      models: {},
      onProgress: (percent) => {
        calls.push(percent)
      },
    })

    expect(calls).toEqual([30, 70])
  })
})
