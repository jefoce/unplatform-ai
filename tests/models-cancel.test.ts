import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import type * as DownloadModule from '@/server/models/download'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'

import { buildModelArchive } from './helpers/model-archive'

const ROOT = path.join(os.tmpdir(), `models-cancel-${process.pid}-${Date.now()}`)
const ARCHIVE = buildModelArchive([{ name: 'model.onnx', body: 'hello world' }]).archive

let download: typeof DownloadModule
let status: typeof StatusModule
let store: typeof StoreModule

function cancelModel(): BuiltinModel {
  return {
    id: 'download-cancel',
    name: 'Download cancel',
    role: 'upscale',
    tier: 'fast',
    archiveUrl: 'https://github.com/test/models/releases/download/models-v1/cancel.tar.zst',
    archiveBytes: ARCHIVE.byteLength,
    extractedBytes: ARCHIVE.byteLength,
    archiveSha256: '0'.repeat(64),
    license: 'MIT',
    minFreeMemoryMb: 1,
  }
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  download = await import('@/server/models/download')
  status = await import('@/server/models/status')
  store = await import('@/server/models/store')
})

beforeEach(() => {
  download.resetModelDownloadState()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('model download cancel', () => {
  it('keeps the part file so the next attempt resumes', async () => {
    const model = cancelModel()
    const target = store.modelDir(model)
    let isStarted = false

    await store.ensureModelsDir()
    await fs.writeFile(store.modelPartPath(model), ARCHIVE.subarray(0, 5))

    const fetcher: typeof fetch = (_input, init) => {
      return new Promise((_resolve, reject) => {
        isStarted = true

        const signal = init?.signal

        if (isNil(signal)) {
          reject(new Error('missing signal'))

          return
        }

        signal.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })
    }

    download.configureModelDownload({
      fetch: fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    const task = download.runModelDownload(model)

    await vi.waitFor(() => {
      expect(isStarted).toBe(true)
    })

    await download.cancelModelDownload(model.id)
    await task

    expect(await fs.readFile(store.modelPartPath(model))).toEqual(ARCHIVE.subarray(0, 5))
    await expect(fs.stat(target)).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getModelView(model)

    expect(view.state).toBe('absent')
    expect(view.bytesOnDisk).toBe(5)
  })
})
