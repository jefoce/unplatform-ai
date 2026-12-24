import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { POST } from '@/app/api/images/batch/route'
import type { UploadItem } from '@/core/schemas/upload-item'
import { getImage, saveImage } from '@/server/repos/images'
import { saveUploadItem } from '@/server/repos/upload-record'
import { getUpload } from '@/server/repos/uploads'
import { deleteImage, deleteOutput } from '@/server/services/image-actions'

import { imageRecord } from './helpers/image-record'
import { exists, savedOutput } from './helpers/mask-attached'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

async function saveUpload(sourceRecordId?: string): Promise<string> {
  const upload: UploadItem = {
    id: randomUUID(),
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: '.png',
    originalName: 'file.png',
    sourceRecordId,
    sizeBytes: 3,
    createdAt: new Date().toISOString(),
  }

  await saveUploadItem(upload)

  return upload.id
}

/** One record with a mask run, private uploads, and one upload another record still uses. */
async function fixture() {
  const recordId = randomUUID()
  const childId = randomUUID()
  const output = savedOutput(recordId)
  const file = path.join(process.env.STORAGE_ROOT ?? '', 'images', output.file)
  const linked = await saveUpload(recordId)
  const childLinked = await saveUpload(childId)
  const maskPrimary = await saveUpload()
  const shared = await saveUpload()

  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, 'png')

  await saveImage(
    imageRecord({
      id: recordId,
      status: 'completed',
      outputs: [output],
      input: { references: [shared], maskPrimaryImageId: maskPrimary },
    }),
  )

  await saveImage(
    imageRecord({
      id: childId,
      status: 'completed',
      attachedTo: { recordId, versionId: 'version-1' },
    }),
  )

  await saveImage(
    imageRecord({ id: randomUUID(), status: 'completed', input: { references: [shared] } }),
  )

  return { recordId, childId, output, file, linked, childLinked, maskPrimary, shared }
}

type Fixture = Awaited<ReturnType<typeof fixture>>

async function deleteInBatch(item: Fixture): Promise<string> {
  const response = await POST(
    new Request('http://127.0.0.1:3000/api/images/batch', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        'content-type': 'application/json',
        'sec-fetch-site': 'same-origin',
      },
      body: JSON.stringify({
        action: 'delete',
        outputs: [{ recordId: item.recordId, outputId: item.output.id }],
      }),
    }),
  )

  const body = (await response.json()) as { done: string[] }

  return body.done.includes(item.output.id) ? 'deleted' : 'skipped'
}

const WAYS = {
  record: (item: Fixture) => {
    return deleteImage(item.recordId)
  },
  'last output': (item: Fixture) => {
    return deleteOutput({ recordId: item.recordId, outputId: item.output.id })
  },
  batch: deleteInBatch,
}

describe('every way to delete an image', () => {
  it.each(Object.entries(WAYS))('%s leaves nothing private behind', async (_, remove) => {
    const item = await fixture()

    expect(await remove(item)).toBe('deleted')

    expect(await getImage(item.recordId)).toBeNull()
    expect(await getImage(item.childId)).toBeNull()
    expect(await exists(item.file)).toBe(false)
    expect(await getUpload(item.linked)).toBeNull()
    expect(await getUpload(item.childLinked)).toBeNull()
    expect(await getUpload(item.maskPrimary)).toBeNull()
    expect(await getUpload(item.shared)).not.toBeNull()
  })
})
