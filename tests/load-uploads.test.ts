import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { type GenerationInput, GENERATOR_TABS } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-load-uploads-'))

process.env.STORAGE_ROOT = root

const { loadUploads, loadUploadsByIds } = await import('@/server/uploads/uploads')
const { saveUploadItem } = await import('@/server/repos/upload-record')
const { uploadPaths } = await import('@/server/paths')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function uploadItem(originalName: string): UploadItem {
  return {
    id: randomUUID(),
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: '.png',
    originalName,
    sizeBytes: 3,
    sha256: randomUUID().replaceAll('-', ''),
    createdAt: new Date().toISOString(),
  }
}

async function saveUpload(item: UploadItem): Promise<UploadItem> {
  const file = uploadPaths(item.id, item.ext).media

  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, 'png')

  return saveUploadItem(item)
}

function inputWithReferences(ids: readonly string[]): GenerationInput {
  return {
    presetId: 'preset',
    tab: GENERATOR_TABS[0],
    prompt: '',
    audio: false,
    duration: 4,
    aspectRatio: '16:9',
    resolution: '720p',
    quality: null,
    frames: { start: null, end: null },
    references: [...ids],
    seed: null,
  }
}

describe('load uploads', () => {
  it('returns existing uploads by unique id and skips unknown ids', async () => {
    const first = await saveUpload(uploadItem('first.png'))
    const second = await saveUpload(uploadItem('second.png'))
    const unknown = randomUUID()

    const loaded = await loadUploadsByIds([first.id, second.id, first.id, unknown])

    expect(Object.keys(loaded).sort()).toEqual([first.id, second.id].sort())
    expect(loaded[first.id]?.originalName).toBe('first.png')
    expect(loaded[second.id]?.originalName).toBe('second.png')
  })

  it('loads only uploads referenced by a generation input', async () => {
    const referenced = await saveUpload(uploadItem('referenced.png'))
    const unreferenced = await saveUpload(uploadItem('unreferenced.png'))
    const input = inputWithReferences([referenced.id])

    const loaded = await loadUploads(input)

    expect(Object.keys(loaded)).toEqual([referenced.id])
    expect(loaded[referenced.id]?.id).toBe(referenced.id)
    expect(loaded[unreferenced.id]).toBeUndefined()
  })
})
