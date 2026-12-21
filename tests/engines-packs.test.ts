import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { CUDA_PROVIDER_FILES, type EnginePack } from '@/core/engines/engine-pack'
import type * as DownloadModule from '@/server/engines/download'
import type * as PacksModule from '@/server/engines/packs'
import type * as StatusModule from '@/server/engines/status'

import { buildTar } from './helpers/model-archive'

const ROOT = path.join(os.tmpdir(), `engines-packs-${process.pid}-${Date.now()}`)
const CUDA_FILE = CUDA_PROVIDER_FILES[0]
const SHARED_FILE = CUDA_PROVIDER_FILES[1]

let packs: typeof PacksModule
let status: typeof StatusModule
let download: typeof DownloadModule

function sha256Of(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

function fixtureArchive(): Buffer {
  return gzipSync(
    buildTar([
      { name: 'onnxruntime-linux-x64-gpu_cuda12-1.31.1/', type: '5' },
      { name: 'onnxruntime-linux-x64-gpu_cuda12-1.31.1/LICENSE', body: 'MIT' },
      { name: `onnxruntime-linux-x64-gpu_cuda12-1.31.1/lib/${CUDA_FILE}`, body: 'cuda-body' },
      { name: `onnxruntime-linux-x64-gpu_cuda12-1.31.1/lib/${SHARED_FILE}`, body: 'shared-body' },
    ]),
  )
}

function makePack(archive: Buffer, overrides: Partial<EnginePack> = {}): EnginePack {
  return {
    id: 'onnxruntime-cuda',
    name: 'NVIDIA CUDA runtime',
    platforms: ['linux-x64'],
    version: '1.31.1',
    provider: 'cuda',
    license: 'MIT',
    archiveUrl: 'https://github.com/test/onnxruntime/releases/download/v1.31.1/cuda.tgz',
    archiveBytes: archive.byteLength,
    archiveSha256: sha256Of(archive),
    files: [...CUDA_PROVIDER_FILES],
    ...overrides,
  }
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

function bytesOf(body: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(body)
}

interface FakeFetch {
  fetcher: typeof fetch
  seen: string[]
  ranges: string[]
}

function fakeFetch(archive: Buffer, options: { isHeld?: boolean } = {}): FakeFetch {
  const seen: string[] = []
  const ranges: string[] = []
  let release: (() => void) | null = null
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  const fetcher: typeof fetch = async (input, init) => {
    const url = requestUrl(input)
    const headers = new Headers(init?.headers)
    const range = headers.get('range')

    seen.push(url)
    ranges.push(range ?? '')

    if (options.isHeld === true) {
      await new Promise<void>((resolve, reject) => {
        const signal = init?.signal

        if (signal?.aborted === true) {
          reject(new Error('Aborted'))

          return
        }

        const onAbort = () => {
          reject(new Error('Aborted'))
        }

        signal?.addEventListener('abort', onAbort, { once: true })
        void gate.then(() => {
          signal?.removeEventListener('abort', onAbort)
          resolve()
        })
      })
    }

    if (range === null) {
      return new Response(bytesOf(archive), {
        status: 200,
        headers: { 'content-length': String(archive.byteLength) },
      })
    }

    const start = Number(range.replace('bytes=', '').replace('-', ''))
    const slice = archive.subarray(start)

    return new Response(bytesOf(slice), {
      status: 206,
      headers: { 'content-length': String(slice.byteLength) },
    })
  }

  return {
    fetcher,
    seen,
    ranges,
  }
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  packs = await import('@/server/engines/packs')
  status = await import('@/server/engines/status')
  download = await import('@/server/engines/download')
})

beforeEach(async () => {
  download.resetEnginePackState()
  await fs.rm(path.join(ROOT, 'engines'), { recursive: true, force: true })
  await fs.rm(path.join(ROOT, 'runtime'), { recursive: true, force: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('engine pack download and install', () => {
  it('downloads, verifies, extracts only provider files and records the marker', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive)
    const fake = fakeFetch(archive)

    download.configureEnginePackDownload({ fetch: fake.fetcher })
    await download.runEnginePackDownload(pack)

    expect(fake.seen).toEqual([pack.archiveUrl])

    const dir = packs.packDir(pack)

    expect((await fs.readdir(dir)).sort()).toEqual(['.pack.json', CUDA_FILE, SHARED_FILE])
    expect(await fs.readFile(path.join(dir, CUDA_FILE), 'utf8')).toBe('cuda-body')
    expect(await fs.readFile(path.join(dir, SHARED_FILE), 'utf8')).toBe('shared-body')
    expect((await fs.stat(path.join(dir, CUDA_FILE))).mode & 0o777).toBe(0o755)

    const marker = await packs.readPackMarker(pack)

    expect(marker).toMatchObject({
      id: pack.id,
      version: pack.version,
      files: [...CUDA_PROVIDER_FILES],
      archiveSha256: pack.archiveSha256,
    })
    await expect(fs.stat(packs.packPartPath(pack))).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getEnginePackView(pack)

    expect(view.state).toBe('installed')
    expect(view.totalBytes).toBe(archive.byteLength)
    expect(view.bytesOnDisk).toBeGreaterThan(0)
    expect(view.license).toEqual({ id: 'MIT', url: 'https://spdx.org/licenses/MIT.html' })
  })

  it('resumes a partial part file with a range request', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive)
    const fake = fakeFetch(archive)
    const part = packs.packPartPath(pack)

    await fs.mkdir(path.dirname(part), { recursive: true })
    await fs.writeFile(part, archive.subarray(0, 5))

    download.configureEnginePackDownload({ fetch: fake.fetcher })
    await download.runEnginePackDownload(pack)

    expect(fake.ranges).toEqual(['bytes=5-'])
    expect(await packs.isEnginePackInstalled(pack)).toBe(true)
  })

  it('rejects a checksum mismatch, drops the part and records the failed state', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive, { archiveSha256: '0'.repeat(64) })
    const fake = fakeFetch(archive)

    download.configureEnginePackDownload({ fetch: fake.fetcher })

    await expect(download.runEnginePackDownload(pack)).rejects.toMatchObject({ kind: 'checksum' })

    await expect(fs.stat(packs.packPartPath(pack))).rejects.toMatchObject({ code: 'ENOENT' })

    const view = await status.getEnginePackView(pack)

    expect(view.state).toBe('failed')
    expect(view.errorKind).toBe('checksum')
    expect(view.error).toContain('Checksum mismatch')
  })

  it('rejects a size mismatch as a network error', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive, { archiveBytes: archive.byteLength + 8 })
    const fake = fakeFetch(archive)

    download.configureEnginePackDownload({ fetch: fake.fetcher })

    await expect(download.runEnginePackDownload(pack)).rejects.toMatchObject({ kind: 'network' })
    expect(await packs.isEnginePackInstalled(pack)).toBe(false)
  })

  it('serves active views, rejects concurrent queue and delete with 409, and cancels', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive)
    const fake = fakeFetch(archive, { isHeld: true })
    const part = packs.packPartPath(pack)

    await fs.mkdir(path.dirname(part), { recursive: true })
    await fs.writeFile(part, archive.subarray(0, 5))
    download.configureEnginePackDownload({ fetch: fake.fetcher })

    const queued = await download.queueEnginePackDownload(pack)

    expect(queued.state).toBe('downloading')

    await expect(download.queueEnginePackDownload(pack)).rejects.toMatchObject({ status: 409 })
    await expect(download.removeEnginePack(pack)).rejects.toMatchObject({ status: 409 })

    await download.cancelEnginePackDownload(pack.id)
    await vi.waitFor(async () => {
      expect(await packs.isEnginePackInstalled(pack)).toBe(false)
      expect(status.isEnginePackDownloading(pack.id)).toBe(false)
    })

    const view = await status.getEnginePackView(pack)

    expect(view.state).toBe('absent')
    expect(view.bytesOnDisk).toBe(5)
  })

  it('finishes a queued download in the background', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive, { id: 'onnxruntime-queued' })
    const fake = fakeFetch(archive)

    download.configureEnginePackDownload({ fetch: fake.fetcher })
    await download.queueEnginePackDownload(pack)

    await vi.waitFor(async () => {
      expect(await packs.isEnginePackInstalled(pack)).toBe(true)
    })

    const view = await status.getEnginePackView(pack)

    expect(view.state).toBe('installed')
  })

  it('removes the pack folder and state', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive)
    const fake = fakeFetch(archive)

    download.configureEnginePackDownload({ fetch: fake.fetcher })
    await download.runEnginePackDownload(pack)
    await download.removeEnginePack(pack)

    await expect(fs.stat(packs.packDir(pack))).rejects.toMatchObject({ code: 'ENOENT' })
    expect((await status.getEnginePackView(pack)).state).toBe('absent')
  })

  it('requires the marker, files and shipped runtime version', async () => {
    const archive = fixtureArchive()
    const pack = makePack(archive)
    const dir = packs.packDir(pack)

    expect(await packs.isEnginePackInstalled(pack)).toBe(false)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, CUDA_FILE), 'cuda')
    await fs.writeFile(path.join(dir, SHARED_FILE), 'shared')
    await packs.writePackMarker({ pack, dir })

    expect(await packs.isEnginePackInstalled(pack)).toBe(true)
    expect(await packs.isEnginePackInstalled({ ...pack, version: '1.30.0' })).toBe(false)

    await packs.writePackMarker({ pack: { ...pack, archiveSha256: '1'.repeat(64) }, dir })
    expect(await packs.isEnginePackInstalled(pack)).toBe(false)

    await packs.writePackMarker({ pack, dir })
    await fs.rm(path.join(dir, CUDA_FILE))
    expect(await packs.isEnginePackInstalled(pack)).toBe(false)
  })

  it('lists only packs for the requested platform', async () => {
    const linux = await status.listEnginePackViews('linux-x64')

    expect(linux.map((pack) => pack.id)).toContain('onnxruntime-cuda')
    expect(await status.listEnginePackViews('darwin-arm64')).toEqual([])
  })
})
