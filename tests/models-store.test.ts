import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { MODEL_TIER_IDS_BY_ROLE } from '@/core/models/model-constants'
import { type BuiltinModel, MODEL_DOWNLOAD_HOSTS } from '@/core/models/model-schema'
import { findBuiltinModel, listBuiltinModels } from '@/server/models/manifest'
import type * as StoreModule from '@/server/models/store'

const ROOT = path.join(os.tmpdir(), `models-store-${process.pid}-${Date.now()}`)
const ARCHIVE_SHA = '0'.repeat(64)

let store: typeof StoreModule

function makeModel(id: string): BuiltinModel {
  return {
    id,
    name: 'Store test model',
    role: 'upscale',
    tier: 'fast',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/fixture.tar.zst',
    archiveBytes: 4,
    extractedBytes: 4,
    archiveSha256: ARCHIVE_SHA,
    license: 'MIT',
    minFreeMemoryMb: 1,
  }
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  store = await import('@/server/models/store')
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('built-in model manifest', () => {
  it('lists every archive', () => {
    const models = listBuiltinModels()

    expect(
      models.map((model) => {
        return model.id
      }),
    ).toEqual([
      'birefnet-lite',
      'ddcolor-tiny',
      'depth-anything-3-small',
      'gfpgan-1-4',
      'isnet-general-use',
      'lama-fp32',
      'migan-512',
      'nafnet-sidd',
      'realesr-anime6b',
      'realesr-x4v3',
      'rife-4',
      'sam2-base',
      'sam2-tiny',
      'parakeet-tdt-v3',
      'tiger-dnr',
      'htdemucs-6s',
      'supertonic-3',
      'u2net',
      'upscale-quality',
      'wav2arkit',
      'yunet',
    ])

    expect(findBuiltinModel('missing-model')).toBeUndefined()
  })

  it('pins every archive to an HTTPS release URL and a checksum', () => {
    for (const model of listBuiltinModels()) {
      expect(model.archiveUrl.startsWith('https://')).toBe(true)
      expect(MODEL_DOWNLOAD_HOSTS).toContain(new URL(model.archiveUrl).hostname)
      expect(model.archiveUrl.endsWith('.tar.zst')).toBe(true)
      expect(model.archiveSha256).toMatch(/^[0-9a-f]{64}$/u)
      expect(model.archiveBytes).toBeGreaterThan(0)
      expect(model.license).not.toBe('')
      expect(model.minFreeMemoryMb).toBeGreaterThan(0)

      const tierIds = MODEL_TIER_IDS_BY_ROLE[model.role]

      if (tierIds.length === 0) {
        expect(model.tier).toBeUndefined()
      } else {
        expect(tierIds).toContain(model.tier)
      }
    }
  })

  it('keeps ids unique', () => {
    const ids = listBuiltinModels().map((model) => {
      return model.id
    })

    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('model store', () => {
  it('reports installed only when the marker matches the manifest hash', async () => {
    const model = makeModel('test-store-installed')
    const dir = store.modelDir(model)

    expect(await store.isModelInstalled(model)).toBe(false)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'model.onnx'), 'abcd')
    await store.writeInstalledMarker({ model, dir, installedAt: '2026-01-01T00:00:00.000Z' })

    expect(await store.isModelInstalled(model)).toBe(true)
    expect(store.totalModelBytes(model)).toBe(4)
  })

  it('re-downloads when the marker hash differs from the manifest', async () => {
    const model = makeModel('test-store-stale')
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })

    await store.writeInstalledMarker({
      model: { ...model, archiveSha256: '1'.repeat(64) },
      dir,
    })

    expect(await store.isModelInstalled(model)).toBe(false)
  })

  it('counts the part file as bytes on disk', async () => {
    const model = makeModel('test-store-part')

    await store.ensureModelsDir()
    await fs.writeFile(store.modelPartPath(model), 'ab')

    expect(await store.modelBytesOnDisk(model)).toBe(2)
    expect(await store.isModelInstalled(model)).toBe(false)
  })

  it('sums the part file and the installed folder', async () => {
    const model = makeModel('test-store-part-folder')
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'model.onnx'), 'abcd')
    await fs.writeFile(store.modelPartPath(model), 'ab')

    expect(await store.modelBytesOnDisk(model)).toBe(6)
  })

  it('removes the model dir and the part file', async () => {
    const model = makeModel('test-store-delete')
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'model.onnx'), 'abcd')
    await fs.writeFile(store.modelPartPath(model), 'ab')

    await store.deleteModelFiles(model)

    await expect(fs.stat(dir)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(fs.stat(store.modelPartPath(model))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
