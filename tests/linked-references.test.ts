import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord, ImageSavedOutput } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { imageRecord } from './helpers/image-record'
import { pngBytes, savedOutput } from './helpers/mask-attached'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-linked-refs-'))
const IMAGES = path.join(ROOT, 'images')
const VIDEOS = path.join(ROOT, 'videos')
const EDITS = path.join(ROOT, 'edits')
const UPLOADS = path.join(ROOT, 'uploads')

vi.stubEnv('STORAGE_ROOT', ROOT)

await fs.mkdir(UPLOADS, { recursive: true })

vi.mock('@/server/jobs/image-submit-queue', () => {
  return {
    startImageSubmit: async () => {},
    cancelScheduledImageSubmit: () => {},
  }
})

const { resolveMediaRef } = await import('@/server/fs/media-ref')
const { saveEditStack } = await import('@/server/repos/edit-stacks')
const { saveGeneration } = await import('@/server/repos/generations')
const { saveImage } = await import('@/server/repos/images')
const { saveUploadItem } = await import('@/server/repos/upload-record')
const { getUpload, uploadExists } = await import('@/server/repos/uploads')
const { createLinkUpload } = await import('@/server/services/uploads')

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

async function writeFileAt(file: string, bytes: Uint8Array | string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, bytes)
}

function imageWithOutput(recordId: string, fileName: string): ImageRecord {
  const output: ImageSavedOutput = { ...savedOutput(recordId), file: fileName }

  return imageRecord({ id: recordId, status: 'completed', outputs: [output] })
}

async function saveLinkedVideoUpload(params: {
  target: string
  sourceRecordId: string
  refVersionId: string | null
  bytes: Uint8Array
}): Promise<UploadItem> {
  const { target, sourceRecordId, refVersionId, bytes } = params
  const id = randomUUID()
  const media = path.join(UPLOADS, `${id}.mp4`)

  await fs.mkdir(UPLOADS, { recursive: true })
  await fs.symlink(target, media, 'file')

  const item: UploadItem = {
    id,
    source: 'link',
    kind: 'video',
    mime: 'video/mp4',
    ext: '.mp4',
    originalName: 'clip.mp4',
    target,
    linkMode: 'symlink',
    sourceRecordId,
    refVersionId,
    sizeBytes: bytes.length,
    createdAt: new Date().toISOString(),
  }

  await saveUploadItem(item)

  return item
}

function videoGenerationRecord(recordId: string): GenerationRecord {
  return {
    id: recordId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'completed',
    provider: 'openrouter',
    input: {
      presetId: 'seedance-2-5',
      tab: 'references',
      prompt: '',
      audio: false,
      duration: 5,
      aspectRatio: '16:9',
      resolution: '720p',
      quality: null,
      frames: { start: null, end: null },
      references: [],
      seed: null,
    },
    preset: { id: 'seedance-2-5', title: 'Seedance', slug: 'seedance' },
    inputsSnapshot: {},
    seedUsed: null,
    favorite: false,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      pricePerSec: null,
      priceSource: 'mock',
      estimatedUsd: 0,
      actualUsd: null,
      isByok: null,
      billed: null,
    },
    output: { video: `videos/${recordId}.mp4` },
  }
}

it('resolves an image record link after the output file moves', async () => {
  const recordId = randomUUID()
  const oldName = `${recordId}-0.png`
  const oldFile = path.join(IMAGES, oldName)
  const bytes = await pngBytes(8, 8)

  await writeFileAt(oldFile, bytes)
  await saveImage(imageWithOutput(recordId, oldName))

  const upload = await createLinkUpload({
    absPath: oldFile,
    sourceRecordId: recordId,
    refVersionId: null,
  })

  const movedName = `${recordId}-moved.png`
  const movedFile = path.join(IMAGES, movedName)

  await fs.rename(oldFile, movedFile)
  await saveImage(imageWithOutput(recordId, movedName))

  const resolved = await resolveMediaRef(['uploads', upload.id])

  expect(resolved.absolutePath).toBe(movedFile)
  expect((await getUpload(upload.id))?.missing).toBe(false)
  expect(await uploadExists((await getUpload(upload.id)) as UploadItem)).toBe(true)
  expect(await fs.readFile(movedFile)).toEqual(bytes)
})

it('resolves an image edit version link after the version file moves', async () => {
  const recordId = randomUUID()
  const versionId = randomUUID()
  const oldFile = path.join(EDITS, recordId, `${versionId}.png`)
  const bytes = await pngBytes(9, 8)

  await writeFileAt(oldFile, bytes)
  await saveImage(imageRecord({ id: recordId, status: 'completed', outputs: [] }))

  const version: EditVersion = {
    id: versionId,
    parentId: null,
    toolId: 'tool',
    file: `edits/${recordId}/${versionId}.png`,
    width: 8,
    height: 8,
    hasAlpha: true,
    label: 'Edit',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }

  await saveEditStack({ recordId, coverId: versionId, versions: [version] })

  const upload = await createLinkUpload({
    absPath: oldFile,
    sourceRecordId: recordId,
    refVersionId: versionId,
  })

  const movedName = `${versionId}-moved.png`
  const movedFile = path.join(EDITS, recordId, movedName)
  const movedVersion = { ...version, file: `edits/${recordId}/${movedName}` }

  await fs.rename(oldFile, movedFile)
  await saveEditStack({ recordId, coverId: versionId, versions: [movedVersion] })

  const resolved = await resolveMediaRef(['uploads', upload.id])

  expect(resolved.absolutePath).toBe(movedFile)
  expect((await getUpload(upload.id))?.missing).toBe(false)
})

it('resolves a video generation version link after the version file moves', async () => {
  const recordId = randomUUID()
  const versionId = randomUUID()
  const oldFile = path.join(EDITS, recordId, `${versionId}.mp4`)
  const bytes = Buffer.from('video-version-bytes')

  await writeFileAt(oldFile, bytes)

  const version: EditVersion = {
    id: versionId,
    parentId: null,
    toolId: 'tool',
    file: `edits/${recordId}/${versionId}.mp4`,
    width: 64,
    height: 32,
    hasAlpha: false,
    label: 'Edit',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }

  const stack: EditStack = { recordId, coverId: versionId, versions: [version] }

  await saveEditStack(stack)
  await writeFileAt(path.join(VIDEOS, `${recordId}.mp4`), bytes)

  await saveGeneration(videoGenerationRecord(recordId))

  const upload = await saveLinkedVideoUpload({
    target: oldFile,
    sourceRecordId: recordId,
    refVersionId: versionId,
    bytes,
  })

  const movedName = `${versionId}-moved.mp4`
  const movedFile = path.join(EDITS, recordId, movedName)
  const movedVersion = { ...version, file: `edits/${recordId}/${movedName}` }

  await fs.rename(oldFile, movedFile)
  await saveEditStack({ recordId, coverId: versionId, versions: [movedVersion] })

  const resolved = await resolveMediaRef(['uploads', upload.id])

  expect(resolved.absolutePath).toBe(movedFile)
  expect((await getUpload(upload.id))?.missing).toBe(false)
})

it('reports missing when an id-resolved app-owned file is gone', async () => {
  const recordId = randomUUID()
  const fileName = `${recordId}-0.png`
  const file = path.join(IMAGES, fileName)

  await writeFileAt(file, await pngBytes(10, 8))
  await saveImage(imageWithOutput(recordId, fileName))

  const upload = await createLinkUpload({
    absPath: file,
    sourceRecordId: recordId,
    refVersionId: null,
  })

  await fs.unlink(file)

  await expect(resolveMediaRef(['uploads', upload.id])).rejects.toMatchObject({ status: 404 })
  expect((await getUpload(upload.id))?.missing).toBe(true)
})

it('keeps path links to user files working and tracks their file', async () => {
  const source = path.join(ROOT, 'user-files', `${randomUUID()}.png`)
  const bytes = await pngBytes(11, 8)

  await writeFileAt(source, bytes)
  await fs.mkdir(UPLOADS, { recursive: true })

  const upload = await createLinkUpload({ absPath: source })
  const resolved = await resolveMediaRef(['uploads', upload.id])

  expect(resolved.absolutePath).toBe(path.join(UPLOADS, `${upload.id}${upload.ext}`))
  expect((await getUpload(upload.id))?.missing).toBe(false)

  await fs.rename(source, `${source}.moved`)

  expect((await getUpload(upload.id))?.missing).toBe(true)
})
