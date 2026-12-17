import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { POSTER_WIDTHS, THUMB_MAX_BYTES, THUMB_WIDTH } from '../src/core/constants'
import { checkRunOutput } from '../src/server/jobs/tool-run-store'
import { encodeWebpUnderCap } from '../src/server/media/webp-cap'
import { required } from './helpers/required'

const VIEWER_WIDTH = 1280
const CASE_TIMEOUT_MS = 180_000

const SIZES = [
  { width: 8192, height: 8192 },
  { width: 16384, height: 4096 },
] as const

let dir = ''

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-large-image-'))
})

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

function targetWidths(): number[] {
  return [THUMB_WIDTH, VIEWER_WIDTH, required(POSTER_WIDTHS.at(-1), 'poster width')]
}

async function writeImage(width: number, height: number): Promise<string> {
  const file = path.join(dir, `${String(width)}x${String(height)}.png`)

  await sharp({ create: { width, height, channels: 3, background: '#334455' } })
    .png()
    .toFile(file)

  return file
}

describe('large images', () => {
  for (const size of SIZES) {
    it(
      `renders a thumb, a viewer and a poster from ${String(size.width)}x${String(size.height)}`,
      async () => {
        const file = await writeImage(size.width, size.height)

        for (const width of targetWidths()) {
          const capped = await encodeWebpUnderCap({ input: file, width })
          const meta = await sharp(capped.buffer).metadata()

          expect(meta.format, 'format').toBe('webp')
          expect(meta.width, 'width').toBeGreaterThan(0)
          expect(meta.width, 'width').toBeLessThanOrEqual(width)
          expect(meta.height, 'height').toBeGreaterThan(0)
          expect(capped.buffer.length, 'bytes').toBeLessThanOrEqual(THUMB_MAX_BYTES)
        }

        const checked = await checkRunOutput({
          file,
          kind: 'image',
          width: size.width,
          height: size.height,
        })

        expect(checked).toMatchObject({ file })
      },
      CASE_TIMEOUT_MS,
    )
  }
})
