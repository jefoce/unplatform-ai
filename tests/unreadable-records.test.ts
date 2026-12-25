import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { CallOutcome } from '@/server/jobs/image-calls'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import type { ImageRecord } from '../src/core/schemas/image-record'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { failReads } from './helpers/disk-fault'
import { imageRecord } from './helpers/image-record'
import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `cf-unreadable-records-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

vi.mock('node:fs/promises', async (original) => {
  const { faultyFs } = await import('./helpers/disk-fault')

  return faultyFs(original)
})

const { saveOutcome } = await import('@/server/jobs/image-outputs')
const { recoverFailedSaving } = await import('@/server/jobs/image-reconcile')
const { deleteGeneration } = await import('@/server/jobs/generation-actions')
const generations = await import('@/server/repos/generations')
const images = await import('@/server/repos/images')
const { createFileUpload } = await import('@/server/uploads/uploads')

beforeAll(async () => {
  for (const name of ['videos', 'images', 'uploads', 'edits', 'tools', 'tmp', 'data']) {
    await fs.mkdir(path.join(ROOT, name), { recursive: true })
  }
})

let shade = 0

function png(): Promise<Buffer> {
  shade += 1

  return sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: shade, g: 2, b: 3 } },
  })
    .png()
    .toBuffer()
}

function pendingImage(): ImageRecord {
  return imageRecord({
    id: randomUUID(),
    outputs: [
      { id: randomUUID(), index: 0, status: 'pending' },
      { id: randomUUID(), index: 1, status: 'pending' },
    ],
  })
}

async function outcome(): Promise<CallOutcome> {
  const item = { b64: (await png()).toString('base64'), mediaType: 'image/png' }

  return { start: 0, count: 2, items: [item, item], costUsd: 0.04, error: null, isUncertain: false }
}

async function pictureFiles(id: string): Promise<string[]> {
  const names = await fs.readdir(path.join(ROOT, 'images'))

  return names.filter((name) => {
    return name.startsWith(id) && name.endsWith('.png')
  })
}

describe('new pictures whose record cannot be read', () => {
  it('are saved after a short disk error', async () => {
    const record = await images.saveImage(pendingImage())
    const result = await outcome()

    await failReads({ file: `${record.id}.json`, count: 1 }, () => {
      return saveOutcome({ record, outcome: result, resolved: [result] })
    })

    expect(await pictureFiles(record.id)).toHaveLength(2)

    const saved = await images.loadImage(record.id)

    expect(saved?.outputs).toMatchObject([{ status: 'saved' }, { status: 'saved' }])
  })

  it('stay on disk while the error lasts, and are picked up after it', async () => {
    const record = await images.saveImage(pendingImage())
    const result = await outcome()

    await failReads({ file: `${record.id}.json` }, async () => {
      await expect(saveOutcome({ record, outcome: result, resolved: [result] })).rejects.toThrow(
        'Unreadable json',
      )

      await recoverFailedSaving(record.id)
    })

    expect(await pictureFiles(record.id)).toHaveLength(2)

    await recoverFailedSaving(record.id)

    expect(await images.loadImage(record.id)).toMatchObject({
      status: 'completed',
      outputs: [{ status: 'saved' }, { status: 'saved' }],
    })
  })

  it('are removed when the item was deleted', async () => {
    const record = await images.saveImage(pendingImage())
    const result = await outcome()

    await images.deleteImageFiles(record.id)
    await saveOutcome({ record, outcome: result, resolved: [result] })

    expect(await pictureFiles(record.id)).toEqual([])
  })
})

function upload(): Promise<UploadItem> {
  return png().then((bytes) => {
    return createFileUpload({ bytes, originalName: 'input.png' })
  })
}

function videoUsing(item: UploadItem): Promise<GenerationRecord> {
  const base = storedRecord(randomUUID())

  return generations.saveGeneration({
    ...base,
    input: { ...base.input, references: [item.id] },
  })
}

function hasInput(item: UploadItem): Promise<boolean> {
  return fs.stat(path.join(ROOT, 'uploads', `${item.id}${item.ext}`)).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

let stamp = Date.now()

/** Makes the next list read the directory again. */
async function touch(name: string): Promise<void> {
  stamp += 10_000
  await fs.utimes(path.join(ROOT, name), new Date(stamp), new Date(stamp))
}

describe('an input two items share', () => {
  it('stays when the other item could not be listed', async () => {
    const item = await upload()
    const deleted = await videoUsing(item)
    const kept = await videoUsing(item)

    await touch('videos')

    await failReads({ file: `${kept.id}.json` }, () => {
      return generations.listGenerations()
    })

    expect(await deleteGeneration(deleted.id)).toBe('deleted')
    expect(await hasInput(item)).toBe(true)
  })

  it('stays while the other item still cannot be read', async () => {
    const item = await upload()
    const deleted = await videoUsing(item)
    const kept = await videoUsing(item)

    await touch('videos')

    await failReads({ file: `${kept.id}.json` }, () => {
      return deleteGeneration(deleted.id)
    })

    expect(await hasInput(item)).toBe(true)
  })

  it('stays when the folder of a picture that uses it could not be read', async () => {
    const item = await upload()
    const deleted = await videoUsing(item)

    await images.saveImage(imageRecord({ id: randomUUID(), input: { references: [item.id] } }))
    await touch('images')

    await failReads({ file: `${path.sep}images` }, () => {
      return images.listImages()
    })

    await deleteGeneration(deleted.id)

    expect(await hasInput(item)).toBe(true)
  })

  it('goes away with the last item that uses it', async () => {
    const item = await upload()
    const first = await videoUsing(item)
    const last = await videoUsing(item)

    await deleteGeneration(first.id)
    expect(await hasInput(item)).toBe(true)

    await deleteGeneration(last.id)
    expect(await hasInput(item)).toBe(false)
  })
})
