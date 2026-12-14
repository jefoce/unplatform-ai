import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-downloads-move-'))

vi.stubEnv('STORAGE_ROOT', root)

const downloads = path.join(root, 'downloads')
const videos = path.join(root, 'videos')
const uploads = path.join(root, 'uploads')
const images = path.join(root, 'images')
const tools = path.join(root, 'tools')
const edits = path.join(root, 'edits')
const data = path.join(root, 'data')

const { DOWNLOADS_MOVE_MARKER, migrateDownloadsDir } =
  await import('../src/server/fs/migrate-downloads')

const { repairDownloadsPaths } = await import('../src/server/fs/repair-downloads')

const { resolveMediaRef } = await import('../src/server/fs/media-ref')

const marker = DOWNLOADS_MOVE_MARKER

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await Promise.all(
    [downloads, videos, uploads, images, tools, edits, data].map(async (dir) => {
      await fs.rm(dir, { recursive: true, force: true })
    }),
  )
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

const UPLOAD_ID = '11111111-1111-4111-8111-111111111111'

interface LinkedUploadParams {
  target: string
  linkMode: string
}

async function writeLinkedUpload(params: LinkedUploadParams): Promise<string> {
  const { target, linkMode } = params
  const media = path.join(uploads, `${UPLOAD_ID}.mp4`)

  await fs.mkdir(uploads, { recursive: true })
  await fs.symlink(target, media, 'file')

  await fs.writeFile(
    path.join(uploads, `${UPLOAD_ID}.json`),
    JSON.stringify({
      id: UPLOAD_ID,
      source: 'link',
      kind: 'video',
      mime: 'video/mp4',
      ext: '.mp4',
      originalName: 'clip.mp4',
      target,
      linkMode,
      sizeBytes: 7,
      createdAt: new Date().toISOString(),
    }),
  )

  return media
}

async function readUploadTarget(): Promise<string> {
  const record: unknown = JSON.parse(
    await fs.readFile(path.join(uploads, `${UPLOAD_ID}.json`), 'utf8'),
  )

  return (record as { target: string }).target
}

describe('repairDownloadsPaths', () => {
  it.skipIf(process.platform === 'win32')(
    're-points a symlinked upload after the downloads move',
    async () => {
      await writeFile(downloads, 'clip.mp4', 'video-a')

      const media = await writeLinkedUpload({
        target: path.join(downloads, 'clip.mp4'),
        linkMode: 'symlink',
      })

      await migrateDownloadsDir()

      expect(await readUploadTarget()).toBe(path.join(videos, 'clip.mp4'))
      expect(await fs.readlink(media)).toBe(path.join(videos, 'clip.mp4'))
      await expect(fs.stat(media)).resolves.toBeTruthy()
    },
  )

  it.skipIf(process.platform === 'win32')(
    'repairs an already-moved store when the marker is present',
    async () => {
      await writeFile(videos, 'clip.mp4', 'video-a')
      await fs.mkdir(data, { recursive: true })
      await fs.writeFile(marker, JSON.stringify({ from: 'downloads', to: 'videos' }))

      const media = await writeLinkedUpload({
        target: path.join(downloads, 'clip.mp4'),
        linkMode: 'symlink',
      })

      const result = await migrateDownloadsDir()

      expect(result.status).toBe('none')
      expect(await readUploadTarget()).toBe(path.join(videos, 'clip.mp4'))
      expect(await fs.readlink(media)).toBe(path.join(videos, 'clip.mp4'))
    },
  )

  it.skipIf(process.platform === 'win32')('is idempotent on the second boot', async () => {
    await writeFile(videos, 'clip.mp4', 'video-a')
    await fs.mkdir(data, { recursive: true })
    await fs.writeFile(marker, JSON.stringify({ from: 'downloads', to: 'videos' }))

    await writeLinkedUpload({
      target: path.join(downloads, 'clip.mp4'),
      linkMode: 'symlink',
    })

    await migrateDownloadsDir()
    const repaired = await repairDownloadsPaths()

    expect(repaired).toEqual({ uploads: 0, records: 0 })
  })

  it('rewrites absolute downloads paths in folders and records', async () => {
    await writeFile(videos, 'clip.mp4', 'video-a')
    await fs.mkdir(data, { recursive: true })

    await fs.writeFile(
      path.join(data, 'folders.json'),
      JSON.stringify([{ id: 'f1', name: 'downloads', path: downloads, addedAt: 'now' }]),
    )

    await fs.mkdir(images, { recursive: true })

    await fs.writeFile(
      path.join(images, 'a.json'),
      JSON.stringify({ inputsSnapshot: { ref: { target: path.join(downloads, 'clip.mp4') } } }),
    )

    const repaired = await repairDownloadsPaths()
    const folders: unknown = JSON.parse(await fs.readFile(path.join(data, 'folders.json'), 'utf8'))
    const image: unknown = JSON.parse(await fs.readFile(path.join(images, 'a.json'), 'utf8'))

    expect(repaired.records).toBe(2)
    expect((folders as { path: string }[])[0]?.path).toBe(videos)

    expect(
      (image as { inputsSnapshot: { ref: { target: string } } }).inputsSnapshot.ref.target,
    ).toBe(path.join(videos, 'clip.mp4'))
  })
})

describe('repairDownloadsPaths relative download refs', () => {
  it('rewrites a relative downloads ref in an edit stack', async () => {
    await writeFile(videos, 'clip.mp4', 'video-a')

    const stackDir = path.join(edits, 'record-1')
    const stackFile = path.join(stackDir, 'stack.json')

    await fs.mkdir(stackDir, { recursive: true })

    await fs.writeFile(
      stackFile,
      JSON.stringify({
        versions: [
          { id: 'root', file: 'downloads/clip.mp4' },
          { id: 'edit', file: 'edits/record-1/edit.mp4' },
        ],
      }),
    )

    await repairDownloadsPaths()

    const stack = JSON.parse(await fs.readFile(stackFile, 'utf8')) as {
      versions: { id: string; file: string }[]
    }

    expect(stack.versions[1]?.file).toBe('edits/record-1/edit.mp4')
    expect(stack.versions[0]?.file).toBe('videos/clip.mp4')
  })
})
