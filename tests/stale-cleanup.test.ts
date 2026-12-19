import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-stale-cleanup-'))

process.env.STORAGE_ROOT = root

const { cleanupStale } = await import('../src/server/fs/stale-cleanup')
const { IMAGES_DIR, STORAGE_TMP_DIR, UPLOADS_DIR, VIDEOS_DIR } = await import('../src/server/paths')

function oldTime(): Date {
  return new Date(Date.now() - UPLOAD_CLEANUP_MS - 60_000)
}

beforeAll(async () => {
  await Promise.all(
    [VIDEOS_DIR, IMAGES_DIR, UPLOADS_DIR, STORAGE_TMP_DIR].map(async (dir) => {
      await fs.mkdir(dir, { recursive: true })
    }),
  )
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('stale cleanup', () => {
  it('removes stale part files, temp files and temp dirs, keeping fresh ones', async () => {
    const old = oldTime()
    const oldPart = path.join(VIDEOS_DIR, 'old.mp4.part')
    const freshPart = path.join(VIDEOS_DIR, 'fresh.mp4.part')
    const oldTemp = path.join(UPLOADS_DIR, 'upload-1.tmp-abc')
    const legacyTemp = path.join(IMAGES_DIR, 'image-1.tmp.png')
    const staleDir = path.join(STORAGE_TMP_DIR, 'stale-dir')
    const freshDir = path.join(STORAGE_TMP_DIR, 'fresh-dir')

    await fs.writeFile(oldPart, 'old')
    await fs.writeFile(freshPart, 'fresh')
    await fs.writeFile(oldTemp, 'old')
    await fs.writeFile(legacyTemp, 'old')
    await fs.mkdir(staleDir)
    await fs.writeFile(path.join(staleDir, 'inner.tmp-x'), 'old')
    await fs.mkdir(freshDir)

    await Promise.all([
      fs.utimes(oldPart, old, old),
      fs.utimes(oldTemp, old, old),
      fs.utimes(legacyTemp, old, old),
      fs.utimes(staleDir, old, old),
    ])

    const result = await cleanupStale()

    expect(result.removed).toBe(4)

    expect(await fs.readdir(VIDEOS_DIR)).toEqual(['fresh.mp4.part'])
    expect(await fs.readdir(IMAGES_DIR)).toEqual([])
    expect(await fs.readdir(UPLOADS_DIR)).toEqual([])
    expect(await fs.readdir(STORAGE_TMP_DIR)).toEqual(['fresh-dir'])
  })
})
