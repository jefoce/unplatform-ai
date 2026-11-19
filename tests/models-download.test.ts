import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { BuiltinModel, ModelFile } from '@/core/models/model-schema'
import { MODEL_ERROR_KINDS, MODEL_INSTALL_STATES } from '@/core/models/model-types'
import type * as DownloadModule from '@/server/models/download'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'
import type * as UrlsModule from '@/server/models/urls'

const ROOT = path.join(os.tmpdir(), `models-download-${process.pid}-${Date.now()}`)

let download: typeof DownloadModule
let status: typeof StatusModule
let store: typeof StoreModule
let urls: typeof UrlsModule

interface TestFile {
  path: string
  body: Buffer
  sha256?: string
}

interface TestModelParams {
  id: string
  files: TestFile[]
}

function makeModel(params: TestModelParams): BuiltinModel {
  const revision = 'b'.repeat(40)

  return {
    id: params.id,
    toolRole: 'upscale',
    title: 'Test model',
    revision,
    license: { id: 'MIT', url: 'https://example.com/license' },
    minFreeMemoryMb: 1,
    files: params.files.map((file) => {
      return {
        path: file.path,
        url: `https://huggingface.co/test/repo/resolve/${revision}/${file.path}`,
        sha256: file.sha256 ?? sha256Of(file.body),
        bytes: file.body.byteLength,
      }
    }),
  }
}

function firstFile(model: BuiltinModel): ModelFile {
  const [file] = model.files

  if (isNil(file)) {
    throw new Error('Fixture needs one file')
  }

  return file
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

function routesFor(model: BuiltinModel, bodies: Buffer[]): Map<string, Buffer> {
  const routes = new Map<string, Buffer>()

  for (const [index, file] of model.files.entries()) {
    const body = bodies[index]

    if (!isNil(body)) {
      routes.set(file.url, body)
    }
  }

  return routes
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  download = await import('@/server/models/download')
  status = await import('@/server/models/status')
  store = await import('@/server/models/store')
  urls = await import('@/server/models/urls')
})

beforeEach(() => {
  download.resetModelDownloadState()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('model download', () => {
  it('writes, verifies and renames every file', async () => {
    const body = Buffer.from('hello world')
    const model = makeModel({ id: 'download-ok', files: [{ path: 'model.onnx', body }] })
    const fake = fakeFetch(routesFor(model, [body]))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await download.runModelDownload(model)

    const target = store.modelFilePath({ model, file: firstFile(model) })

    expect(await fs.readFile(target)).toEqual(body)
    expect(fake.seen).toEqual([firstFile(model).url])
    await expect(fs.stat(store.partFilePath(target))).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getModelView(model)

    expect(MODEL_INSTALL_STATES).toContain(view.state)
    expect(view.state).toBe('installed')
    expect(view.bytesOnDisk).toBe(body.byteLength)
    expect(view.totalBytes).toBe(body.byteLength)
  })

  it('resumes from the part file with a range request', async () => {
    const body = Buffer.from('hello world')
    const model = makeModel({ id: 'download-resume', files: [{ path: 'model.onnx', body }] })
    const fake = fakeFetch(routesFor(model, [body]))
    const target = store.modelFilePath({ model, file: firstFile(model) })

    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(store.partFilePath(target), body.subarray(0, 5))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await download.runModelDownload(model)

    expect(fake.ranges).toEqual(['bytes=5-'])
    expect(await fs.readFile(target)).toEqual(body)
  })
})

describe('model download limits', () => {
  it('drops a part file whose checksum does not match', async () => {
    const body = Buffer.from('hello world')

    const model = makeModel({
      id: 'download-checksum',
      files: [{ path: 'model.onnx', body, sha256: '0'.repeat(64) }],
    })

    const fake = fakeFetch(routesFor(model, [body]))

    download.configureModelDownload({
      fetch: fake.fetcher,
      freeBytes: async () => {
        return 1_000_000
      },
    })

    await expect(download.runModelDownload(model)).rejects.toMatchObject({ kind: 'checksum' })
    expect(MODEL_ERROR_KINDS).toContain('checksum')

    const target = store.modelFilePath({ model, file: firstFile(model) })

    await expect(fs.stat(store.partFilePath(target))).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getModelView(model)

    expect(view.state).toBe('failed')
    expect(view.error).toContain('Checksum mismatch')
  })

  it('refuses to start without twice the total size free', async () => {
    const body = Buffer.from('hello world')
    const model = makeModel({ id: 'download-space', files: [{ path: 'model.onnx', body }] })
    const fake = fakeFetch(routesFor(model, [body]))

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
    const body = Buffer.from('abcd')
    const first = makeModel({ id: 'download-queue-a', files: [{ path: 'model.onnx', body }] })
    const second = makeModel({ id: 'download-queue-b', files: [{ path: 'model.onnx', body }] })
    const routes = new Map([...routesFor(first, [body]), ...routesFor(second, [body])])
    let active = 0
    let peak = 0

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input)
      const route = routes.get(url)

      active += 1
      peak = Math.max(peak, active)
      await delay(10)
      active -= 1

      if (route === undefined) {
        return new Response('not found', { status: 404 })
      }

      return new Response(bytesOf(route), {
        status: 200,
        headers: { 'content-length': String(route.length) },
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

describe('model URL guard', () => {
  it('accepts HTTPS on the Hub and rejects other origins', () => {
    expect(() => {
      urls.assertModelUrl('http://huggingface.co/model.onnx')
    }).toThrow('Model URL must use HTTPS on huggingface.co')

    expect(() => {
      urls.assertModelUrl('https://example.com/model.onnx')
    }).toThrow('Model URL must use HTTPS on huggingface.co')
  })

  it('allows Hugging Face LFS and Xet redirect hosts only', () => {
    expect(() => {
      urls.assertModelRedirectUrl('https://us.aws.cdn.hf.co/file')
    }).not.toThrow()

    expect(() => {
      urls.assertModelRedirectUrl('https://evil.example/file')
    }).toThrow('Model redirect left Hugging Face')
  })
})
