import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'

const ROOT = path.join(os.tmpdir(), `models-progress-${process.pid}-${Date.now()}`)

let status: typeof StatusModule
let store: typeof StoreModule

function makeModel(): BuiltinModel {
  return {
    id: 'download-progress-retry',
    name: 'Download progress retry',
    role: 'upscale',
    tier: 'fast',
    archiveUrl: 'https://github.com/test/models/releases/download/models-v1/model.tar.zst',
    archiveBytes: 300,
    extractedBytes: 400,
    archiveSha256: '2'.repeat(64),
    license: 'MIT',
    minFreeMemoryMb: 1,
  }
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  status = await import('@/server/models/status')
  store = await import('@/server/models/store')
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('download progress', () => {
  it('counts compressed bytes only so a retry starts from the new part file', async () => {
    const model = makeModel()
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'model.onnx'), 'x'.repeat(165))

    await store.writeInstalledMarker({
      model: { ...model, archiveSha256: '1'.repeat(64) },
      dir,
    })

    await fs.writeFile(store.modelPartPath(model), 'ab')
    status.setDownloadRecord(model.id, { state: 'downloading', error: null, kind: null })

    const view = await status.getModelView(model)

    expect(view.state).toBe('downloading')
    expect(view.bytesOnDisk).toBe(2)
    expect(view.totalBytes).toBe(300)
  })
})
