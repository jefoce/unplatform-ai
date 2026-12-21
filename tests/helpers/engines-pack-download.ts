import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'

import { CUDA_PROVIDER_FILES, type EnginePack } from '@/core/engines/engine-pack'

import { buildTar } from './model-archive'

const CUDA_FILE = CUDA_PROVIDER_FILES[0]
const SHARED_FILE = CUDA_PROVIDER_FILES[1]

function sha256Of(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

export function fixtureArchive(): Buffer {
  return gzipSync(
    buildTar([
      { name: 'onnxruntime-linux-x64-gpu_cuda12-1.31.1/', type: '5' },
      { name: 'onnxruntime-linux-x64-gpu_cuda12-1.31.1/LICENSE', body: 'MIT' },
      { name: `onnxruntime-linux-x64-gpu_cuda12-1.31.1/lib/${CUDA_FILE}`, body: 'cuda-body' },
      { name: `onnxruntime-linux-x64-gpu_cuda12-1.31.1/lib/${SHARED_FILE}`, body: 'shared-body' },
    ]),
  )
}

export function makePack(archive: Buffer, overrides: Partial<EnginePack> = {}): EnginePack {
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

export interface FakeFetch {
  fetcher: typeof fetch
  seen: string[]
  ranges: string[]
}

export function fakeFetch(archive: Buffer, options: { isHeld?: boolean } = {}): FakeFetch {
  const seen: string[] = []
  const ranges: string[] = []

  const gate = new Promise<void>((resolve) => {
    void resolve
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
