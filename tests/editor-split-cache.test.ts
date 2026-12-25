import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-split-cache-'))

process.env.STORAGE_ROOT = root

const missing = vi.hoisted(() => {
  return new Set<string>()
})

vi.mock('@/server/editor/projects', () => {
  return {
    sourcePath: (ref: string) => {
      const file = missing.has(ref) ? null : ref

      return Promise.resolve(file)
    },
  }
})

const { findSplit, rememberSplit, splitKey } = await import('@/server/editor/split-cache')

const source = path.join(root, 'song.wav')

const PARTS = ['Voice', 'Music', 'Effects'].map((label) => {
  return { label, sourceRef: `uploads/${label}`, startSec: 0, durationSec: 20 }
})

async function stretch(fromSec: number, lengthSec: number) {
  return { key: await splitKey(source, 'scene'), fromSec, lengthSec }
}

beforeEach(async () => {
  missing.clear()
  await fs.rm(path.join(root, 'editor'), { recursive: true, force: true })
  await fs.writeFile(source, 'a song')
  await rememberSplit(await stretch(10, 20), PARTS)
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('an earlier split', () => {
  it('is used again for the same stretch and for any part of it', async () => {
    expect(await findSplit(await stretch(10, 20))).toMatchObject([{ startSec: 0 }, {}, {}])

    expect(await findSplit(await stretch(15, 5))).toEqual(
      PARTS.map((part) => {
        return { ...part, startSec: 5 }
      }),
    )
  })

  it('is found for a copy of the file', async () => {
    const copy = path.join(root, 'renamed.wav')

    await fs.copyFile(source, copy)

    expect(
      await findSplit({ ...(await stretch(10, 20)), key: await splitKey(copy, 'scene') }),
    ).toHaveLength(3)
  })

  it('does not answer for more sound, other parts or a changed file', async () => {
    expect(await findSplit(await stretch(5, 20))).toBeNull()
    expect(await findSplit(await stretch(10, 21))).toBeNull()

    expect(
      await findSplit({ ...(await stretch(10, 20)), key: await splitKey(source, 'song') }),
    ).toBeNull()

    await fs.writeFile(source, 'another song')

    expect(await findSplit(await stretch(10, 20))).toBeNull()
  })

  it('is worked out again when one of its files was deleted', async () => {
    missing.add('uploads/Music')

    expect(await findSplit(await stretch(10, 20))).toBeNull()
  })

  it('gives way to a longer one', async () => {
    await rememberSplit(await stretch(0, 60), PARTS)

    const [name = ''] = await fs.readdir(path.join(root, 'editor', 'splits'))
    const text = await fs.readFile(path.join(root, 'editor', 'splits', name), 'utf8')

    expect(JSON.parse(text)).toMatchObject({ splits: [{ fromSec: 0, lengthSec: 60 }] })
    expect(await findSplit(await stretch(12, 3))).toMatchObject([{ startSec: 12 }, {}, {}])
  })
})
