import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import { MODEL_ERROR_KINDS, MODEL_INSTALL_STATES } from '@/core/models/model-types'
import type * as DownloadModule from '@/server/models/download'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'

import { buildModelArchive } from './helpers/model-archive'

const ROOT = path.join(os.tmpdir(), `models-download-${process.pid}-${Date.now()}`)

const MODEL_FILE = 'model.onnx'
const MODEL_BODY = 'weights'
const LICENSE_BODY = 'MIT\n'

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

function fixtureArchive(): Buffer {
  return buildModelArchive([
    { name: MODEL_FILE, body: MODEL_BODY },
    { name: 'LICENSE', body: LICENSE_BODY },
  ]).archive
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

interface FakeFetch {
  fetcher: typeof fetch
  seen: string[]
  ranges: string[]
}

function fakeFetch(routes: Map<string, Buffer>): FakeFetch {
  const seen: string[] = []
  const ranges: string[] = []

  const fetcher: typeof fetch = async (input, init) => {
    const url = requestUrl(input)
    const body = routes.get(url)

    seen.push(url)

    if (body === undefined) {
      return new Response('not found', { status: 404 })
    }

    const headers = new Headers(init?.headers)
    const range = headers.get('range')

    ranges.push(range ?? '')

    if (range === null) {
      return new Response(bytesOf(body), {
        status: 200,
        headers: { 'content-length': String(body.byteLength) },
      })
    }

    const start = Number(range.replace('bytes=', '').replace('-', ''))
    const slice = body.subarray(start)

    return new Response(bytesOf(slice), {
      status: 206,
      headers: { 'content-length': String(slice.byteLength) },
    })
  }

  return { fetcher, seen, ranges }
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

describe('model download', () => {
  it('downloads, verifies, extracts and deletes the archive', async () => {
    const archive = fixtureArchive()
    const model = makeModel({ id: 'download-ok', archive })
    const fake = fakeFetch(new Map([[model.archiveUrl, archive]]))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await download.runModelDownload(model)

    expect(fake.seen).toEqual([model.archiveUrl])

    expect(await fs.readFile(store.modelFilePath({ model, name: MODEL_FILE }), 'utf8')).toBe(
      MODEL_BODY,
    )

    expect(await fs.readFile(store.modelFilePath({ model, name: 'LICENSE' }), 'utf8')).toBe(
      LICENSE_BODY,
    )

    await expect(fs.stat(store.modelPartPath(model))).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getModelView(model)

    expect(MODEL_INSTALL_STATES).toContain(view.state)
    expect(view.state).toBe('installed')
    expect(view.tier).toBe('fast')
    expect(view.floor).toBe(1)
    expect(view.totalBytes).toBe(archive.byteLength)
  })

  it('resumes from the part file with a range request', async () => {
    const archive = fixtureArchive()
    const model = makeModel({ id: 'download-resume', archive })
    const fake = fakeFetch(new Map([[model.archiveUrl, archive]]))

    await store.ensureModelsDir()
    await fs.writeFile(store.modelPartPath(model), archive.subarray(0, 5))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await download.runModelDownload(model)

    expect(fake.ranges).toEqual(['bytes=5-'])

    expect(await fs.readFile(store.modelFilePath({ model, name: MODEL_FILE }), 'utf8')).toBe(
      MODEL_BODY,
    )
  })

  it('re-downloads when the installed marker has another hash', async () => {
    const archive = fixtureArchive()
    const model = makeModel({ id: 'download-stale', archive })
    const fake = fakeFetch(new Map([[model.archiveUrl, archive]]))
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })

    await store.writeInstalledMarker({
      model: { ...model, archiveSha256: '1'.repeat(64) },
      dir,
    })

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await download.runModelDownload(model)

    expect(fake.seen).toEqual([model.archiveUrl])
    expect(await store.isModelInstalled(model)).toBe(true)
  })
})

describe('model download limits', () => {
  it('drops the part file whose checksum does not match', async () => {
    const archive = fixtureArchive()
    const model = makeModel({ id: 'download-checksum', archive, sha256: '0'.repeat(64) })
    const fake = fakeFetch(new Map([[model.archiveUrl, archive]]))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await expect(download.runModelDownload(model)).rejects.toMatchObject({ kind: 'checksum' })
    expect(MODEL_ERROR_KINDS).toContain('checksum')
    await expect(fs.stat(store.modelPartPath(model))).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getModelView(model)

    expect(view.state).toBe('failed')
    expect(view.error).toContain('Checksum mismatch')
  })

  it('refuses to start without 2.5 times the archive free', async () => {
    const archive = fixtureArchive()
    const model = makeModel({ id: 'download-space', archive })
    const fake = fakeFetch(new Map([[model.archiveUrl, archive]]))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 10
      },
    })

    await expect(download.runModelDownload(model)).rejects.toMatchObject({ kind: 'no-space' })
    await expect(download.runModelDownload(model)).rejects.toThrow('10 bytes free')
    expect(fake.seen).toEqual([])
  })

  it('runs one download at a time', async () => {
    const firstArchive = fixtureArchive()
    const secondArchive = buildModelArchive([{ name: MODEL_FILE, body: 'other' }]).archive
    const first = makeModel({ id: 'download-queue-a', archive: firstArchive })
    const second = makeModel({ id: 'download-queue-b', archive: secondArchive })

    const routes = new Map([
      [first.archiveUrl, firstArchive],
      [second.archiveUrl, secondArchive],
    ])

    let active = 0
    let peak = 0

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input)
      const route = routes.get(url)

      active += 1
      peak = Math.max(peak, active)
      await delay(10)
      active -= 1

      if (isNil(route)) {
        return new Response('not found', { status: 404 })
      }

      return new Response(bytesOf(route), {
        status: 200,
        headers: { 'content-length': String(route.byteLength) },
      })
    }

    download.configureModelDownload({
      fetch: fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await Promise.all([download.runModelDownload(first), download.runModelDownload(second)])

    expect(peak).toBe(1)
  })
})

describe('download progress', () => {
  it('counts compressed bytes only so a retry starts from the new part file', async () => {
    const archive = fixtureArchive()
    const model = makeModel({ id: 'download-progress-retry', archive })
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, MODEL_FILE), 'old-weights')
    await store.writeInstalledMarker({
      model: { ...model, archiveSha256: '1'.repeat(64) },
      dir,
    })
    await fs.writeFile(store.modelPartPath(model), 'ab')
    status.setDownloadRecord(model.id, { state: 'downloading', error: null, kind: null })

    const view = await status.getModelView(model)

    expect(view.state).toBe('downloading')
    expect(view.bytesOnDisk).toBe(2)
    expect(view.totalBytes).toBe(archive.byteLength)
  })
})
