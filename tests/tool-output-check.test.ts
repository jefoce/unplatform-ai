import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { checkRunOutput } from '@/server/jobs/tool-run-store'

const fixtures = path.join(process.cwd(), 'tests', 'fixtures', 'media')
const videoFixture = path.join(fixtures, 'sample.mp4')
const imageFixture = path.join(fixtures, 'sample.png')

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-output-check-'))
})

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

async function writeGarbage(name: string, bytes: number): Promise<string> {
  const file = path.join(dir, name)

  await fs.writeFile(file, Buffer.alloc(bytes))

  return file
}

describe('checkRunOutput', () => {
  it('reads video size from the encoded file, not the source', async () => {
    const checked = await checkRunOutput({
      file: videoFixture,
      kind: 'video',
      width: 1,
      height: 1,
      durationSec: 99,
    })

    expect(checked.width).toBeGreaterThan(1)
    expect(checked.height).toBeGreaterThan(1)
    expect(checked.durationSec).not.toBe(99)
  })

  it('rejects an empty video and removes it', async () => {
    const file = path.join(dir, 'empty.mp4')

    await fs.writeFile(file, Buffer.alloc(0))

    await expect(
      checkRunOutput({ file, kind: 'video', width: 320, height: 240, durationSec: 1 }),
    ).rejects.toThrow('The tool produced an empty file')

    await expect(fs.stat(file)).rejects.toThrow()
  })

  it('rejects a video that ffmpeg cannot read', async () => {
    const file = await writeGarbage('broken.mp4', 4096)

    await expect(
      checkRunOutput({ file, kind: 'video', width: 320, height: 240, durationSec: 1 }),
    ).rejects.toThrow()

    await expect(fs.stat(file)).rejects.toThrow()
  })

  it('accepts a decodable image', async () => {
    const checked = await checkRunOutput({
      file: imageFixture,
      kind: 'image',
      width: 60,
      height: 40,
    })

    expect(checked).toMatchObject({ file: imageFixture })
  })

  it('rejects an image sharp cannot decode', async () => {
    const file = await writeGarbage('broken.png', 4096)

    await expect(checkRunOutput({ file, kind: 'image', width: 60, height: 40 })).rejects.toThrow()

    await expect(fs.stat(file)).rejects.toThrow()
  })
})
