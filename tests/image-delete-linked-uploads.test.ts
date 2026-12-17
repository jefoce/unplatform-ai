import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { getImage, saveImage } from '@/server/repos/images'
import { saveUploadItem } from '@/server/repos/upload-record'
import { getUpload } from '@/server/repos/uploads'
import { deleteImage } from '@/server/services/image-actions'

import { imageRecord } from './helpers/image-record'
import { savedOutput } from './helpers/mask-attached'

describe('deleting a record cleans linked uploads', () => {
  it('removes an unreferenced upload linked to a deleted record output', async () => {
    const recordId = randomUUID()
    const output = savedOutput(recordId)
    const file = path.join(process.env.STORAGE_ROOT ?? '', 'images', output.file)
    const record = imageRecord({ id: recordId, status: 'completed', outputs: [output] })

    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, 'png')
    await saveImage(record)

    const upload: UploadItem = {
      id: randomUUID(),
      source: 'link',
      kind: 'image',
      mime: 'image/png',
      ext: '.png',
      originalName: output.file,
      target: file,
      linkMode: 'symlink',
      sourceRecordId: recordId,
      refVersionId: null,
      sizeBytes: 3,
      createdAt: new Date().toISOString(),
    }

    await saveUploadItem(upload)

    expect(await deleteImage(recordId)).toBe('deleted')
    expect(await getImage(recordId)).toBeNull()
    expect(await getUpload(upload.id)).toBeNull()
  })
})
