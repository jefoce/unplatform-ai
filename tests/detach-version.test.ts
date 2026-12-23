import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import type { ImageRecord } from '../src/core/schemas/image-record'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-detach-version-'))

process.env.STORAGE_ROOT = root

const detach = await import('../src/server/edits/detach')
const edits = await import('../src/server/repos/edit-stacks')
const images = await import('../src/server/repos/images')
const { HttpError } = await import('../src/server/errors')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function imageRecord(id: string): ImageRecord {
  const now = '2026-01-01T00:00:00.000Z'

  return {
    id,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'gemini-3.1-flash-image', title: 'Nano Banana 2', slug: 'gemini-3-1-flash' },
    input: {
      presetId: 'gemini-3.1-flash-image',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'unknown',
      billed: false,
    },
  }
}

function editVersion(params: { id: string; recordId: string; status: EditVersion['status'] }) {
  const { id, recordId, status } = params

  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `edits/${recordId}/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Upscale 4x',
    createdAt: '2026-01-01T00:00:00.000Z',
    status,
  }
}

async function seedStack(): Promise<EditStack> {
  const recordId = randomUUID()
  const versionId = randomUUID()

  await images.saveImage(imageRecord(recordId))

  const dir = path.join(root, 'edits', recordId)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, `${versionId}.png`), Buffer.from('version-bytes'))

  const stack: EditStack = {
    recordId,
    coverId: versionId,
    versions: [editVersion({ id: versionId, recordId, status: 'completed' })],
  }

  await edits.saveEditStack(stack)

  return stack
}

describe('detach edit version', () => {
  it('saves a completed version as a new image record', async () => {
    const stack = await seedStack()
    const version = stack.versions[0]

    if (version === undefined) {
      throw new Error('seed stack has no version')
    }

    const recordId = await detach.detachEditVersion({
      recordId: stack.recordId,
      versionId: version.id,
    })

    const saved = await images.getImage(recordId)

    expect(saved?.derivedFrom).toBe(stack.recordId)
    expect(saved?.outputs[0]?.status).toBe('saved')

    const detachedStack = await edits.readEditStack(recordId)

    expect(detachedStack?.versions).toHaveLength(1)
    expect(detachedStack?.versions[0]?.label).toBe('Original')
  })

  it('refuses a version that is not completed', async () => {
    const recordId = randomUUID()
    const versionId = randomUUID()

    await edits.saveEditStack({
      recordId,
      coverId: versionId,
      versions: [editVersion({ id: versionId, recordId, status: 'failed' })],
    })

    const attempt = detach.detachEditVersion({ recordId, versionId })

    await expect(attempt).rejects.toBeInstanceOf(HttpError)
    await expect(attempt).rejects.toMatchObject({ status: 400 })
  })
})
