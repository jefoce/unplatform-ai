import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import { getImage, saveImage } from '@/server/repos/images'
import { deleteImage, discardAttachedImage } from '@/server/services/image-actions'

import { imageRecord } from './helpers/image-record'
import { exists, savedOutput } from './helpers/mask-attached'

interface RecordParams {
  id?: string
  attachedTo?: ImageRecord['attachedTo']
  outputs?: ImageRecord['outputs']
}

function completedRecord(params: RecordParams = {}): ImageRecord {
  return imageRecord({
    status: 'completed',
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.5,
      actualUsd: 0.5,
      priceSource: 'mock',
      billed: true,
    },
    ...params,
  })
}

describe('deleting attached mask data', () => {
  it('drops the generation media and keeps the cost', async () => {
    const generationId = randomUUID()
    const output = savedOutput(generationId)
    const file = path.join(process.env.STORAGE_ROOT ?? '', 'images', output.file)

    const record = completedRecord({
      id: generationId,
      attachedTo: { recordId: randomUUID(), versionId: 'version-1' },
      outputs: [output],
    })

    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, 'png')
    await saveImage(record)

    await discardAttachedImage(generationId)

    const saved = await getImage(generationId)

    expect(saved?.cost.actualUsd).toBe(0.5)
    expect(saved?.outputs).toEqual([])
    expect(await exists(file)).toBe(false)
  })

  it('deletes attached records with their source record', async () => {
    const source = completedRecord()

    const attached = completedRecord({
      attachedTo: { recordId: source.id, versionId: 'version-1' },
    })

    await saveImage(source)
    await saveImage(attached)

    expect(await deleteImage(source.id)).toBe('deleted')
    expect(await getImage(source.id)).toBeNull()
    expect(await getImage(attached.id)).toBeNull()
  })
})
