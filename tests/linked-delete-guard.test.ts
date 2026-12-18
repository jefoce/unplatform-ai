import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { imageRecord } from './helpers/image-record'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-linked-delete-guard-'))
const VIDEOS = path.join(ROOT, 'videos')
const IMAGES = path.join(ROOT, 'images')
const UPLOADS = path.join(ROOT, 'uploads')

vi.stubEnv('STORAGE_ROOT', ROOT)

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const { DELETE } = await import('@/app/api/edits/[record-id]/versions/[version-id]/route')
const { saveEditStack } = await import('@/server/repos/edit-stacks')
const { getGeneration, saveGeneration } = await import('@/server/repos/generations')
const { getImage, saveImage } = await import('@/server/repos/images')
const { saveTool } = await import('@/server/repos/tools')
const { saveUploadItem } = await import('@/server/repos/upload-record')
const { deleteGeneration } = await import('@/server/jobs/generation-actions')
const { deleteImage, deleteOutput } = await import('@/server/services/image-actions')

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

async function writeFileAt(file: string, bytes: string | Uint8Array): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, bytes)
}

async function linkedUpload(params: {
  kind: 'image' | 'video'
  sourceRecordId: string
  refVersionId?: string | null
}): Promise<UploadItem> {
  const { kind, sourceRecordId, refVersionId = null } = params
  const id = randomUUID()
  const ext = kind === 'image' ? '.png' : '.mp4'
  const bytes = Buffer.from('linked media')
  const target = path.join(ROOT, 'source', `${id}${ext}`)

  await writeFileAt(target, bytes)
  await fs.mkdir(UPLOADS, { recursive: true })
  await fs.copyFile(target, path.join(UPLOADS, `${id}${ext}`))

  const item: UploadItem = {
    id,
    source: 'link',
    kind,
    mime: kind === 'image' ? 'image/png' : 'video/mp4',
    ext,
    originalName: `${id}${ext}`,
    target,
    linkMode: 'copy',
    sourceRecordId,
    refVersionId,
    sizeBytes: bytes.length,
    createdAt: new Date().toISOString(),
  }

  await saveUploadItem(item)

  return item
}

function generationRecord(
  id: string,
  uploadIds: string[],
  status: GenerationRecord['status'],
): GenerationRecord {
  return {
    id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status,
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
      references: uploadIds,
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
    output: { video: `videos/${id}.mp4` },
  }
}

function imageWithInput(
  id: string,
  uploadIds: string[],
  status: ImageRecord['status'],
): ImageRecord {
  return imageRecord({
    id,
    status,
    input: { references: uploadIds },
    outputs: [],
  })
}

async function saveToolUsingUpload(uploadId: string): Promise<ToolRecord> {
  const now = new Date().toISOString()

  const tool: ToolRecord = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId },
    inputs: { scale: 2 },
    status: 'running',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }

  await saveTool(tool)

  return tool
}

it('blocks deleting a generation while a pending generation references its link', async () => {
  const recordId = randomUUID()
  const file = path.join(VIDEOS, `${recordId}.mp4`)

  await writeFileAt(file, 'video')
  await saveGeneration(generationRecord(recordId, [], 'completed'))

  const upload = await linkedUpload({ kind: 'video', sourceRecordId: recordId })
  const pendingId = randomUUID()

  await saveGeneration(generationRecord(pendingId, [upload.id], 'pending'))

  await expect(deleteGeneration(recordId)).rejects.toThrow(/job.*us/i)
  expect(await getGeneration(recordId)).not.toBeNull()
  expect(await fs.readFile(file, 'utf8')).toBe('video')
})

it('blocks deleting an image record or output while a pending image job uses its link', async () => {
  const recordId = randomUUID()
  const outputId = randomUUID()
  const fileName = `${recordId}-0.png`
  const file = path.join(IMAGES, fileName)

  await writeFileAt(file, 'png')

  await saveImage(
    imageRecord({
      id: recordId,
      status: 'completed',
      outputs: [
        {
          id: outputId,
          index: 0,
          status: 'saved',
          file: fileName,
          mediaType: 'image/png',
          width: 8,
          height: 8,
          bytes: 3,
          favorite: false,
          seed: null,
        },
      ],
    }),
  )

  const upload = await linkedUpload({ kind: 'image', sourceRecordId: recordId })
  const pendingId = randomUUID()

  await saveImage(imageWithInput(pendingId, [upload.id], 'submitting'))

  await expect(deleteImage(recordId)).rejects.toThrow(/job.*us/i)
  await expect(deleteOutput({ recordId, outputId })).rejects.toThrow(/job.*us/i)
  expect(await getImage(recordId)).not.toBeNull()
  expect(await fs.readFile(file, 'utf8')).toBe('png')
})

it('blocks deleting an edit version while an active tool uses its linked upload', async () => {
  const recordId = randomUUID()
  const rootId = randomUUID()
  const versionId = randomUUID()

  const version: EditVersion = {
    id: versionId,
    parentId: rootId,
    toolId: 'tool',
    file: `edits/${recordId}/${versionId}.png`,
    width: 8,
    height: 8,
    hasAlpha: true,
    label: 'Edit',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }

  const root: EditVersion = {
    ...version,
    id: rootId,
    parentId: null,
    toolId: 'original',
    label: 'Original',
  }

  const stack: EditStack = { recordId, coverId: versionId, versions: [root, version] }

  await writeFileAt(path.join(ROOT, 'edits', recordId, `${versionId}.png`), 'png')
  await saveEditStack(stack)
  await saveImage(imageRecord({ id: recordId, status: 'completed', outputs: [] }))

  const upload = await linkedUpload({
    kind: 'image',
    sourceRecordId: recordId,
    refVersionId: versionId,
  })

  await saveToolUsingUpload(upload.id)

  const response = await DELETE(
    new Request(`http://127.0.0.1:3000/api/edits/${recordId}/versions/${versionId}`, {
      method: 'DELETE',
      headers: {
        host: '127.0.0.1:3000',
        'sec-fetch-site': 'same-origin',
      },
    }),
    { params: Promise.resolve({ 'record-id': recordId, 'version-id': versionId }) },
  )

  expect(response.status).toBe(409)

  const body: unknown = await response.json()

  expect(JSON.stringify(body)).toMatch(/job.*us/i)
})
