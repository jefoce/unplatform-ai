import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import type * as DownloadModule from '@/server/models/download'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'

const ROOT = path.join(os.tmpdir(), `models-cancel-${process.pid}-${Date.now()}`)
const BODY = Buffer.from('hello world')

let download: typeof DownloadModule
let status: typeof StatusModule
let store: typeof StoreModule

function cancelModel(): BuiltinModel {
  return {
    id: 'download-cancel',
    toolRole: 'upscale',
    title: 'Cancel fixture',
    revision: 'c'.repeat(40),
    license: { id: 'MIT', url: 'https://example.com/license' },
    minFreeMemoryMb: 1,
    files: [
      {
        path: 'model.onnx',
        url: `https://huggingface.co/test/repo/resolve/${'c'.repeat(40)}/model.onnx`,
        sha256: '0'.repeat(64),
        bytes: BODY.byteLength,
      },
    ],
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
    const [file] = model.files

    if (isNil(file)) {
      throw new Error('Fixture needs one file')
    }

    const target = store.modelFilePath({ model, file })
    let isStarted = false

    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(store.partFilePath(target), BODY.subarray(0, 5))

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

    expect(await fs.readFile(store.partFilePath(target))).toEqual(BODY.subarray(0, 5))
    await expect(fs.stat(target)).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getModelView(model)

    expect(view.state).toBe('absent')
    expect(view.bytesOnDisk).toBe(5)
  })
})
