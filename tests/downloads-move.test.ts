import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-downloads-move-'))

vi.stubEnv('STORAGE_ROOT', root)

const downloads = path.join(root, 'downloads')
const videos = path.join(root, 'videos')

const { DOWNLOADS_MOVE_MARKER, migrateDownloadsDir } =
  await import('../src/server/fs/migrate-downloads')

const { resolveMediaRef } = await import('../src/server/fs/media-ref')

const marker = DOWNLOADS_MOVE_MARKER

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await fs.rm(downloads, { recursive: true, force: true })
  await fs.rm(videos, { recursive: true, force: true })
  await fs.rm(path.join(root, 'data'), { recursive: true, force: true })
})

async function writeFile(dir: string, name: string, text: string): Promise<void> {
  const file = path.join(dir, name)

  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, text)
}

async function readText(dir: string, name: string): Promise<string> {
  return fs.readFile(path.join(dir, name), 'utf8')
}

async function missing(file: string): Promise<boolean> {
  return fs.stat(file).then(
    () => {
      return false
    },
    () => {
      return true
    },
  )
}

describe('migrateDownloadsDir', () => {
  it('renames downloads to videos and writes the marker once', async () => {
    await writeFile(downloads, 'a.mp4', 'video-a')

    const result = await migrateDownloadsDir()

    expect(result.status).toBe('moved')
    expect(await readText(videos, 'a.mp4')).toBe('video-a')
    expect(await missing(downloads)).toBe(true)
    await expect(fs.stat(marker)).resolves.toBeTruthy()
    expect((await migrateDownloadsDir()).status).toBe('none')
  })

  it('finishes an interrupted copy without losing the source', async () => {
    await writeFile(downloads, 'a.mp4', 'video-a')
    await writeFile(downloads, 'nested/b.webp', 'poster-b')
    await writeFile(videos, 'a.mp4', 'trunc')
    await fs.mkdir(path.join(videos, 'nested'), { recursive: true })

    const result = await migrateDownloadsDir()

    expect(result.status).toBe('copied')
    expect(await readText(videos, 'a.mp4')).toBe('video-a')
    expect(await readText(videos, 'nested/b.webp')).toBe('poster-b')
    expect(await missing(downloads)).toBe(true)
    await expect(fs.stat(marker)).resolves.toBeTruthy()
  })

  it('keeps every source file when the copy cannot be verified', async () => {
    await writeFile(downloads, 'a.mp4', 'video-a')
    await fs.mkdir(path.join(videos, 'a.mp4'), { recursive: true })

    await expect(migrateDownloadsDir()).rejects.toThrow()

    expect(await readText(downloads, 'a.mp4')).toBe('video-a')
    expect(await missing(marker)).toBe(true)
  })

  it('resolves old downloads refs from videos after the move', async () => {
    await writeFile(downloads, 'clip.mp4', 'video-a')
    await migrateDownloadsDir()

    const media = await resolveMediaRef(['downloads', 'clip.mp4'])

    expect(media.absolutePath).toBe(path.join(videos, 'clip.mp4'))
  })

  it('resolves a downloads ref from the legacy folder before the move', async () => {
    await writeFile(downloads, 'old.mp4', 'video-old')

    const media = await resolveMediaRef(['downloads', 'old.mp4'])

    expect(media.absolutePath).toBe(path.join(downloads, 'old.mp4'))
  })

  it('resolves a videos ref from the current folder', async () => {
    await writeFile(videos, 'new.mp4', 'video-new')

    const media = await resolveMediaRef(['videos', 'new.mp4'])

    expect(media.absolutePath).toBe(path.join(videos, 'new.mp4'))
  })
})
