import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { BuiltinModel, ModelFile } from '@/core/models/model-schema'
import { findBuiltinModel, listBuiltinModels } from '@/server/models/manifest'
import type * as StoreModule from '@/server/models/store'

const ROOT = path.join(os.tmpdir(), `models-store-${process.pid}-${Date.now()}`)

let store: typeof StoreModule

function makeModel(id: string): BuiltinModel {
  const revision = 'a'.repeat(40)

  return {
    id,
    toolRole: 'upscale',
    title: 'Test model',
    revision,
    license: { id: 'MIT', url: 'https://example.com/license' },
    minFreeMemoryMb: 1,
    files: [
      {
        path: 'model.onnx',
        url: `https://huggingface.co/test/repo/resolve/${revision}/model.onnx`,
        sha256: '0'.repeat(64),
        bytes: 4,
      },
    ],
  }
}

function firstFile(model: BuiltinModel): ModelFile {
  const [file] = model.files

  if (isNil(file)) {
    throw new Error('Fixture needs one file')
  }

  return file
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  store = await import('@/server/models/store')
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('built-in model manifest', () => {
  it('lists the three measured models with pinned revisions', () => {
    const models = listBuiltinModels()

    expect(
      models.map((model) => {
        return model.id
      }),
    ).toEqual(['realesr-general-x4v3', 'rmbg-1.4', 'sam2.1-hiera-tiny'])

    expect(findBuiltinModel('missing-model')).toBeUndefined()
  })

  it('pins every file to a revision, a URL and a checksum', () => {
    for (const model of listBuiltinModels()) {
      expect(model.revision).toMatch(/^[0-9a-f]{40}$/)
      expect(model.files.length).toBeGreaterThan(0)

      for (const file of model.files) {
        expect(file.url.startsWith('https://huggingface.co/')).toBe(true)
        expect(file.url).toContain(`/${model.revision}/`)
        expect(file.url.endsWith(`/${file.path}`)).toBe(true)
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/)
        expect(file.bytes).toBeGreaterThan(0)
      }
    }
  })

  it('keeps file names unique inside a revision', () => {
    for (const model of listBuiltinModels()) {
      const names = model.files.map((file) => {
        return path.basename(file.path)
      })

      expect(new Set(names).size).toBe(names.length)
    }
  })
})

describe('model store', () => {
  it('reports absent until every file has the pinned size', async () => {
    const model = makeModel('test-store-installed')
    const target = store.modelFilePath({ model, file: firstFile(model) })

    expect(await store.isModelInstalled(model)).toBe(false)

    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, 'abcd')

    expect(await store.isModelInstalled(model)).toBe(true)
    expect(await store.modelBytesOnDisk(model)).toBe(4)
    expect(store.totalModelBytes(model)).toBe(4)
  })

  it('counts a part file as bytes on disk', async () => {
    const model = makeModel('test-store-part')
    const target = store.modelFilePath({ model, file: firstFile(model) })

    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(store.partFilePath(target), 'ab')

    expect(await store.modelBytesOnDisk(model)).toBe(2)
    expect(await store.isModelInstalled(model)).toBe(false)
  })

  it('removes the files, the part and the empty folders', async () => {
    const model = makeModel('test-store-delete')
    const target = store.modelFilePath({ model, file: firstFile(model) })

    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, 'abcd')
    await fs.writeFile(store.partFilePath(target), 'ab')

    await store.deleteModelFiles(model)

    await expect(fs.stat(target)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(fs.stat(store.partFilePath(target))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(fs.stat(store.modelRevisionDir(model))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
