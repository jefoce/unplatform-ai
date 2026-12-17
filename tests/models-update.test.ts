import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import type * as DownloadModule from '@/server/models/download'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'

import { buildModelArchive } from './helpers/model-archive'

const ROOT = path.join(os.tmpdir(), `models-update-${process.pid}-${Date.now()}`)
const MODEL_FILE = 'model.onnx'

let download: typeof DownloadModule
let status: typeof StatusModule
let store: typeof StoreModule

interface TestModelParams {
  id: string
  archive: Buffer
  sha256?: string
}

function makeModel(params: TestModelParams): BuiltinModel {
  return {
    id: params.id,
    name: 'Update test model',
    role: 'upscale',
    tier: 'fast',
    archiveUrl: `https://github.com/test/models/releases/download/models-v1/${params.id}.tar.zst`,
    archiveBytes: params.archive.byteLength,
    extractedBytes: params.archive.byteLength,
    archiveSha256: params.sha256 ?? sha256Of(params.archive),
    license: 'MIT',
    minFreeMemoryMb: 1,
  }
}

function sha256Of(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

function bytesOf(body: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(body)
}

function requestUrl(input: RequestInfo | URL): string {
  if (input instanceof URL) {
    return input.toString()
  }

  if (input instanceof Request) {
    return input.url
  }

  return input
}

function routeFetch(routes: Map<string, Buffer>): typeof fetch {
  return async (input) => {
    const body = routes.get(requestUrl(input))

    if (body === undefined) {
      return new Response('not found', { status: 404 })
    }

    return new Response(bytesOf(body), {
      status: 200,
      headers: { 'content-length': String(body.byteLength) },
    })
  }
}

function configure(fetchImpl: typeof fetch): void {
  download.configureModelDownload({
    fetch: fetchImpl,
    freeBytes: async () => {
      return 1_000_000
    },
  })
}

interface Deferred {
  promise: Promise<void>
  resolve: () => void
}

function noop(): void {}

function deferred(): Deferred {
  let resolve = noop

  const promise = new Promise<void>((done) => {
    resolve = done
  })

  return { promise, resolve }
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

describe('model update', () => {
  it('keeps the old pack during a download and replaces it after verification', async () => {
    const oldArchive = buildModelArchive([
      { name: MODEL_FILE, body: 'old' },
      { name: 'old-only.bin', body: 'old-only' },
    ]).archive

    const newArchive = buildModelArchive([{ name: MODEL_FILE, body: 'new' }]).archive
    const oldModel = makeModel({ id: 'download-update', archive: oldArchive })
    const newModel = makeModel({ id: 'download-update', archive: newArchive })

    configure(routeFetch(new Map([[oldModel.archiveUrl, oldArchive]])))
    await download.runModelDownload(oldModel)

    const gate = deferred()
    const fetchStarted = deferred()

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input)

      if (url === newModel.archiveUrl) {
        fetchStarted.resolve()
        await gate.promise

        return new Response(bytesOf(newArchive), {
          status: 200,
          headers: { 'content-length': String(newArchive.byteLength) },
        })
      }

      return new Response('not found', { status: 404 })
    }

    configure(fetcher)

    const updating = download.runModelDownload(newModel)

    await fetchStarted.promise

    expect(await store.isModelInstalled(oldModel)).toBe(true)

    expect(
      await fs.readFile(store.modelFilePath({ model: newModel, name: MODEL_FILE }), 'utf8'),
    ).toBe('old')

    expect(
      await fs.readFile(store.modelFilePath({ model: newModel, name: 'old-only.bin' }), 'utf8'),
    ).toBe('old-only')

    expect((await status.getModelView(newModel)).state).toBe('downloading')

    gate.resolve()
    await updating

    expect(await store.isModelInstalled(newModel)).toBe(true)

    expect(
      await fs.readFile(store.modelFilePath({ model: newModel, name: MODEL_FILE }), 'utf8'),
    ).toBe('new')

    await expect(
      fs.stat(store.modelFilePath({ model: newModel, name: 'old-only.bin' })),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('keeps the old pack when the new archive fails verification', async () => {
    const oldArchive = buildModelArchive([{ name: MODEL_FILE, body: 'old' }]).archive
    const newArchive = buildModelArchive([{ name: MODEL_FILE, body: 'new' }]).archive
    const oldModel = makeModel({ id: 'download-update-fail', archive: oldArchive })

    const newModel = makeModel({
      id: 'download-update-fail',
      archive: newArchive,
      sha256: '0'.repeat(64),
    })

    configure(routeFetch(new Map([[oldModel.archiveUrl, oldArchive]])))
    await download.runModelDownload(oldModel)

    configure(routeFetch(new Map([[newModel.archiveUrl, newArchive]])))

    await expect(download.runModelDownload(newModel)).rejects.toMatchObject({ kind: 'checksum' })

    expect(await store.isModelInstalled(oldModel)).toBe(true)

    expect(
      await fs.readFile(store.modelFilePath({ model: newModel, name: MODEL_FILE }), 'utf8'),
    ).toBe('old')
  })
})
