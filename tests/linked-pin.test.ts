import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, expect, it, vi } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'
import { pngBytes, savedOutput } from './helpers/mask-attached'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-linked-pin-'))
const IMAGES = path.join(ROOT, 'images')
const UPLOADS = path.join(ROOT, 'uploads')

vi.stubEnv('STORAGE_ROOT', ROOT)

vi.mock('@/server/jobs/image-submit-queue', () => {
  return {
    startImageSubmit: async () => {},
    cancelScheduledImageSubmit: () => {},
  }
})

const { createLinkUpload } = await import('@/server/services/uploads')
const { pinLinkedUpload } = await import('@/server/services/upload-pin')
const { saveImage, getImage } = await import('@/server/repos/images')
const { getUpload, uploadExists } = await import('@/server/repos/uploads')
const { deleteImage } = await import('@/server/services/image-actions')
const { createImage } = await import('@/server/services/image-create')
const { priceImage } = await import('@/server/services/image-price')

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

function imageWithOutput(recordId: string, fileName: string): ImageRecord {
  const output = { ...savedOutput(recordId), file: fileName }

  return imageRecord({ id: recordId, status: 'completed', outputs: [output] })
}

it('pins the same upload id before record delete and submits it afterwards', async () => {
  const recordId = randomUUID()
  const fileName = `${recordId}-0.png`
  const file = path.join(IMAGES, fileName)
  const bytes = await pngBytes(12, 8)

  await fs.mkdir(IMAGES, { recursive: true })
  await fs.mkdir(UPLOADS, { recursive: true })
  await fs.writeFile(file, bytes)
  await saveImage(imageWithOutput(recordId, fileName))

  const upload = await createLinkUpload({
    absPath: file,
    sourceRecordId: recordId,
    refVersionId: null,
  })

  const pinned = await pinLinkedUpload(upload.id)

  expect(pinned?.id).toBe(upload.id)
  expect(pinned?.source).toBe('file')
  expect(pinned?.target).toBeUndefined()
  expect(pinned?.linkMode).toBeUndefined()
  expect(pinned?.sourceRecordId).toBeUndefined()
  expect(pinned?.refVersionId).toBeUndefined()

  const media = path.join(UPLOADS, `${upload.id}${upload.ext}`)
  const stats = await fs.lstat(media)

  expect(stats.isSymbolicLink()).toBe(false)
  expect(stats.isFile()).toBe(true)
  expect(await fs.readFile(media)).toEqual(bytes)

  expect(await deleteImage(recordId)).toBe('deleted')
  expect(await getImage(recordId)).toBeNull()

  const survived = await getUpload(upload.id)

  expect(survived).not.toBeNull()
  expect(survived?.missing).toBe(false)
  expect(await uploadExists(survived as UploadItem)).toBe(true)

  const preset = imagePreset('seedream-5-0-flash')

  const input = {
    presetId: preset.id,
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [upload.id],
    seed: null,
  }

  const price = await priceImage({ preset, input })

  const created = await createImage({ preset, input, price })

  expect(created.input.references).toEqual([upload.id])
  expect(created.inputsSnapshot?.[upload.id]).toBeTruthy()
})
