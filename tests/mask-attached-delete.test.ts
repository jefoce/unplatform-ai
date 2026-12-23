import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { DELETE } from '@/app/api/edits/[record-id]/versions/[version-id]/route'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { saveEditStack } from '@/server/repos/edit-stacks'
import { getImage, saveImage } from '@/server/repos/images'
import { deleteImage, discardAttachedImage } from '@/server/services/image-actions'

import { imageRecord } from './helpers/image-record'
import { exists, savedOutput } from './helpers/mask-attached'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

interface StackVersionParams {
  id: string
  parentId: string | null
  label: string
  generationId?: string
  isHidden?: boolean
}

function stackVersion(params: StackVersionParams): EditVersion {
  const { id, parentId, label, generationId, isHidden } = params

  return {
    id,
    parentId,
    toolId: 'mask',
    file: `edits/record/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    generationId,
    hidden: isHidden,
  }
}

interface RecordParams {
  id?: string
  attachedTo?: ImageRecord['attachedTo']
  outputs?: ImageRecord['outputs']
}

function completedRecord(params: RecordParams = {}): ImageRecord {
  return imageRecord({
    status: 'completed',
    cost: {
      pricingVersion: 0,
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

  it('keeps a generation a remaining version still references', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const visibleId = randomUUID()
    const hiddenId = randomUUID()
    const generationId = randomUUID()
    const output = savedOutput(generationId)
    const file = path.join(process.env.STORAGE_ROOT ?? '', 'images', output.file)

    const stack: EditStack = {
      recordId,
      coverId: visibleId,
      versions: [
        stackVersion({ id: rootId, parentId: null, label: 'Original' }),
        stackVersion({ id: visibleId, parentId: rootId, label: 'Mask edit', generationId }),
        stackVersion({
          id: hiddenId,
          parentId: visibleId,
          label: 'Raw model output',
          generationId,
          isHidden: true,
        }),
      ],
    }

    await saveEditStack(stack)

    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, 'png')

    await saveImage(
      completedRecord({
        id: generationId,
        attachedTo: { recordId, versionId: visibleId },
        outputs: [output],
      }),
    )

    const response = await DELETE(
      new Request(`http://127.0.0.1:3000/api/edits/${recordId}/versions/${hiddenId}`, {
        method: 'DELETE',
        headers: {
          host: '127.0.0.1:3000',
          'sec-fetch-site': 'same-origin',
        },
      }),
      { params: Promise.resolve({ 'record-id': recordId, 'version-id': hiddenId }) },
    )

    expect(response.status).toBe(204)

    const saved = await getImage(generationId)

    expect(saved?.status).toBe('completed')
    expect(saved?.outputs).toEqual([output])
    expect(await exists(file)).toBe(true)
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
