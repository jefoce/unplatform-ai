import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'

import { imageRecord } from './helpers/image-record'
import { savedOutput } from './helpers/mask-attached'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-linked-repair-'))
const DOWNLOADS = path.join(ROOT, 'downloads')
const VIDEOS = path.join(ROOT, 'videos')
const IMAGES = path.join(ROOT, 'images')
const UPLOADS = path.join(ROOT, 'uploads')
const DATA = path.join(ROOT, 'data')

vi.stubEnv('STORAGE_ROOT', ROOT)

const { DOWNLOADS_MOVE_MARKER, migrateDownloadsDir } = await import('@/server/fs/migrate-downloads')
const { repairDownloadsPaths } = await import('@/server/fs/repair-downloads')

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

async function writeFileAt(file: string, bytes: string | Uint8Array): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, bytes)
}

describe('repairing upload links into legacy downloads', () => {
  it.skipIf(process.platform === 'win32')(
    'repoints an id-linked upload to the resolved record file and stays idempotent',
    async () => {
      const recordId = randomUUID()
      const uploadId = randomUUID()
      const output = savedOutput(recordId)
      const recordFile = path.join(IMAGES, output.file)
      const legacyTarget = path.join(DOWNLOADS, `${recordId}.png`)
      const media = path.join(UPLOADS, `${uploadId}.png`)
      const bytes = Buffer.from('png-bytes')

      await writeFileAt(recordFile, bytes)

      await writeFileAt(
        path.join(IMAGES, `${recordId}.json`),
        JSON.stringify(imageRecord({ id: recordId, status: 'completed', outputs: [output] })),
      )

      await fs.mkdir(path.join(DATA), { recursive: true })
      await fs.writeFile(DOWNLOADS_MOVE_MARKER, JSON.stringify({ from: 'downloads', to: 'videos' }))
      await fs.mkdir(UPLOADS, { recursive: true })
      await fs.symlink(legacyTarget, media, 'file')

      const upload: UploadItem = {
        id: uploadId,
        source: 'link',
        kind: 'image',
        mime: 'image/png',
        ext: '.png',
        originalName: `${recordId}.png`,
        target: legacyTarget,
        linkMode: 'symlink',
        sourceRecordId: recordId,
        refVersionId: null,
        sizeBytes: bytes.length,
        createdAt: new Date().toISOString(),
      }

      await writeFileAt(path.join(UPLOADS, `${uploadId}.json`), JSON.stringify(upload))

      const moved = await migrateDownloadsDir()

      expect(moved.status).toBe('none')

      const saved: unknown = JSON.parse(
        await fs.readFile(path.join(UPLOADS, `${uploadId}.json`), 'utf8'),
      )

      expect((saved as UploadItem).target).toBe(recordFile)
      expect(await fs.readlink(media)).toBe(recordFile)
      await expect(fs.stat(media)).resolves.toBeTruthy()

      expect(await repairDownloadsPaths()).toEqual({ uploads: 0, records: 0 })
    },
  )

  it('leaves the legacy downloads rewrite working for plain path links', async () => {
    await fs.rm(path.join(DATA, DOWNLOADS_MOVE_MARKER), { force: true })
    await writeFileAt(path.join(VIDEOS, 'clip.mp4'), 'video-a')

    const uploadId = randomUUID()
    const legacyTarget = path.join(DOWNLOADS, 'clip.mp4')
    const media = path.join(UPLOADS, `${uploadId}.mp4`)

    await fs.mkdir(UPLOADS, { recursive: true })

    if (process.platform !== 'win32') {
      await fs.symlink(legacyTarget, media, 'file')
    }

    const upload: UploadItem = {
      id: uploadId,
      source: 'link',
      kind: 'video',
      mime: 'video/mp4',
      ext: '.mp4',
      originalName: 'clip.mp4',
      target: legacyTarget,
      linkMode: 'symlink',
      sizeBytes: 7,
      createdAt: new Date().toISOString(),
    }

    await writeFileAt(path.join(UPLOADS, `${uploadId}.json`), JSON.stringify(upload))

    await migrateDownloadsDir()

    const saved: unknown = JSON.parse(
      await fs.readFile(path.join(UPLOADS, `${uploadId}.json`), 'utf8'),
    )

    expect((saved as UploadItem).target).toBe(path.join(VIDEOS, 'clip.mp4'))
    expect(await repairDownloadsPaths()).toEqual({ uploads: 0, records: 0 })
  })
})
