import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as MediaRefModule from '@/server/fs/media-ref'
import type * as ImageDataModule from '@/server/media/image-data-url'
import type * as ThumbsModule from '@/server/media/thumbs'
import type * as FoldersModule from '@/server/repos/folders'
import type * as UploadStagedModule from '@/server/services/upload-staged'
import type * as UploadsModule from '@/server/uploads/uploads'

import { findBuiltFfmpeg } from './helpers/built-ffmpeg'

vi.mock('server-only', () => {
  return {}
})

const ROOT = path.join(process.cwd(), '.cache', `heic-import-test-${process.pid}`)
const MEDIA = path.join(process.cwd(), 'tests', 'fixtures', 'media')
const P3 = path.join(MEDIA, 'sample-heic-p3.heic')
const ROTATED = path.join(MEDIA, 'sample-heic-rotated.heic')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const builtFfmpeg = findBuiltFfmpeg()

if (!isNil(builtFfmpeg)) {
  vi.stubEnv('FFMPEG_PATH', builtFfmpeg)
}

let uploads: typeof UploadsModule
let staged: typeof UploadStagedModule
let folders: typeof FoldersModule
let mediaRef: typeof MediaRefModule
let thumbs: typeof ThumbsModule
let imageData: typeof ImageDataModule
let uploadPaths: (id: string, ext: string) => { media: string }

beforeAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(ROOT, { recursive: true })

  uploads = await import('@/server/uploads/uploads')
  staged = await import('@/server/services/upload-staged')
  folders = await import('@/server/repos/folders')
  mediaRef = await import('@/server/fs/media-ref')
  thumbs = await import('@/server/media/thumbs')
  imageData = await import('@/server/media/image-data-url')
  const paths = await import('@/server/paths')

  uploadPaths = paths.uploadPaths
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })

  if (isNil(PREVIOUS_ROOT)) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }
})

describe.skipIf(isNil(builtFfmpeg))('HEIC import', () => {
  it('converts a linked HEIC to a stored JPEG upload and sends image/jpeg to providers', async () => {
    const sourceDir = path.join(ROOT, 'linked')
    const source = path.join(sourceDir, 'photo.heic')

    await fs.mkdir(sourceDir, { recursive: true })
    await fs.copyFile(P3, source)
    const original = await fs.readFile(source)

    const item = await uploads.createLinkUpload({ absPath: source })

    expect(item.source).toBe('file')
    expect(item.kind).toBe('image')
    expect(item.mime).toBe('image/jpeg')
    expect(item.ext).toBe('.jpg')
    expect(item.originalName).toBe('photo.heic')
    expect(item.target).toBeUndefined()
    expect(item.width).toBe(1600)
    expect(item.height).toBe(1200)
    expect(await fs.readFile(source)).toEqual(original)

    const stored = await fs.readFile(uploadPaths(item.id, item.ext).media)
    const storedMeta = await sharp(stored).metadata()

    expect(storedMeta.format).toBe('jpeg')

    const encoded = await imageData.encodeImages({
      uploads: [item],
      preset: {},
      budgetBytes: 10 * 1024 * 1024,
    })

    expect(encoded.media[item.id]?.url.startsWith('data:image/jpeg;base64,')).toBe(true)
    expect(encoded.plan.images[0]?.format).toBe('jpeg')
  })

  it('converts a staged browser HEIC upload and keeps the original name', async () => {
    const tempDir = path.join(ROOT, 'tmp')
    const temp = path.join(tempDir, 'upload-heic-test.tmp')

    await fs.mkdir(tempDir, { recursive: true })
    await fs.copyFile(ROTATED, temp)

    const item = await staged.createStagedUpload({ temp, originalName: 'IMG_1234.HEIC' })

    expect(item.source).toBe('file')
    expect(item.mime).toBe('image/jpeg')
    expect(item.ext).toBe('.jpg')
    expect(item.originalName).toBe('IMG_1234.HEIC')

    expect(
      await fs.stat(temp).catch(() => {
        return null
      }),
    ).toBeNull()

    const storedMeta = await sharp(uploadPaths(item.id, item.ext).media).metadata()

    expect(storedMeta.format).toBe('jpeg')
  })
})

describe.skipIf(isNil(builtFfmpeg))('HEIC folder import', () => {
  it('lists folder HEIC photos and serves a cached thumbnail', async () => {
    const folderDir = path.join(ROOT, 'photos')
    const photo = path.join(folderDir, 'IMG_0001.HEIC')

    await fs.mkdir(folderDir, { recursive: true })
    await fs.copyFile(P3, photo)

    const folder = await folders.addFolder({ path: folderDir })
    const listing = await folders.listFolderFiles({ folderId: folder.id })

    const listed = listing.files.find((file) => {
      return file.name === 'IMG_0001.HEIC'
    })

    expect(listed?.kind).toBe('image')

    const resolved = await mediaRef.resolveMediaRef(['folders', folder.id, 'IMG_0001.HEIC'])

    expect(resolved.kind).toBe('image')

    const stats = await fs.stat(photo)

    const first = await thumbs.getThumbnail({
      ref: `folders/${folder.id}/IMG_0001.HEIC`,
      absolutePath: resolved.absolutePath,
      kind: 'image',
      mtimeMs: stats.mtimeMs,
      width: 256,
    })

    const thumbMeta = await sharp(first.filePath).metadata()

    expect(thumbMeta.format).toBe('webp')
    expect(thumbMeta.width).toBeGreaterThan(0)
    expect(thumbMeta.height).toBeGreaterThan(0)

    const before = await fs.stat(first.filePath)

    const second = await thumbs.getThumbnail({
      ref: `folders/${folder.id}/IMG_0001.HEIC`,
      absolutePath: resolved.absolutePath,
      kind: 'image',
      mtimeMs: stats.mtimeMs,
      width: 256,
    })

    const after = await fs.stat(second.filePath)

    expect(second.filePath).toBe(first.filePath)
    expect(after.mtimeMs).toBe(before.mtimeMs)
  })
})
