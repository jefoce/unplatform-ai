import { afterEach, describe, expect, it, vi } from 'vitest'

import * as CancelRoute from '@/app/api/engines/packs/[id]/cancel/route'
import * as DownloadRoute from '@/app/api/engines/packs/[id]/download/route'
import * as PackRoute from '@/app/api/engines/packs/[id]/route'
import * as PacksRoute from '@/app/api/engines/packs/route'
import type { EnginePacksResponse } from '@/core/engines/engine-types'
import { invalidateCudaProbeCache } from '@/server/engines/cuda-probe'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const BASE = 'http://127.0.0.1:3000'

function request(method: string, path: string, host = '127.0.0.1:3000'): Request {
  return new Request(`${BASE}${path}`, {
    method,
    headers: { host, 'sec-fetch-site': 'same-origin' },
  })
}

function context(id: string) {
  return { params: Promise.resolve({ id }) }
}

function stubPlatform(platform: string, arch: string): () => void {
  const platformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform')
  const archDescriptor = Object.getOwnPropertyDescriptor(process, 'arch')

  Object.defineProperty(process, 'platform', { value: platform, configurable: true })
  Object.defineProperty(process, 'arch', { value: arch, configurable: true })

  return () => {
    if (platformDescriptor) {
      Object.defineProperty(process, 'platform', platformDescriptor)
    }

    if (archDescriptor) {
      Object.defineProperty(process, 'arch', archDescriptor)
    }
  }
}

afterEach(() => {
  invalidateCudaProbeCache()
})

describe('engine pack routes', () => {
  it('reports an unsupported platform without packs or probes', async () => {
    const restore = stubPlatform('darwin', 'arm64')

    try {
      invalidateCudaProbeCache()
      const response = await PacksRoute.GET(request('GET', '/api/engines/packs'))
      const body = (await response.json()) as EnginePacksResponse

      expect(response.status).toBe(200)
      expect(body.platform).toBe('darwin-arm64')
      expect(body.supported).toBe(false)

      expect(body.probe).toMatchObject({
        supported: false,
        available: false,
        ready: false,
        reason: 'Not available on this computer',
      })

      expect(body.packs).toEqual([])
    } finally {
      restore()
    }
  })

  it('lists the Linux pack and its device probe on Linux x64', async () => {
    const restore = stubPlatform('linux', 'x64')

    try {
      invalidateCudaProbeCache()
      const response = await PacksRoute.GET(request('GET', '/api/engines/packs'))
      const body = (await response.json()) as EnginePacksResponse

      expect(response.status).toBe(200)
      expect(body.platform).toBe('linux-x64')
      expect(body.supported).toBe(true)
      expect(body.probe.supported).toBe(true)

      expect(
        body.packs.map((pack) => {
          return pack.id
        }),
      ).toContain('onnxruntime-cuda')

      expect(body.packs[0]?.state).toBe('absent')
    } finally {
      restore()
    }
  })

  it('refuses foreign hosts', async () => {
    const response = await PacksRoute.GET(request('GET', '/api/engines/packs', 'evil.example'))

    expect(response.status).toBe(403)
  })
})

describe('engine pack route actions', () => {
  it('validates ids and platform before queueing a download', async () => {
    const restore = stubPlatform('darwin', 'arm64')

    try {
      const invalid = await DownloadRoute.POST(
        request('POST', '/api/engines/packs/Bad_Id/download'),
        context('Bad_Id'),
      )

      expect(invalid.status).toBe(400)

      const missing = await DownloadRoute.POST(
        request('POST', '/api/engines/packs/onnxruntime-unknown/download'),
        context('onnxruntime-unknown'),
      )

      expect(missing.status).toBe(404)

      const unsupported = await DownloadRoute.POST(
        request('POST', '/api/engines/packs/onnxruntime-cuda/download'),
        context('onnxruntime-cuda'),
      )

      expect(unsupported.status).toBe(400)

      expect(((await unsupported.json()) as { error: string }).error).toBe(
        'Only available on Linux x64',
      )
    } finally {
      restore()
    }
  })

  it('returns 404 for unknown packs on cancel and delete', async () => {
    const cancel = await CancelRoute.POST(
      request('POST', '/api/engines/packs/onnxruntime-unknown/cancel'),
      context('onnxruntime-unknown'),
    )

    const remove = await PackRoute.DELETE(
      request('DELETE', '/api/engines/packs/onnxruntime-unknown'),
      context('onnxruntime-unknown'),
    )

    expect(cancel.status).toBe(404)
    expect(remove.status).toBe(404)
  })

  it('cancels and deletes a pack that is not active', async () => {
    const cancel = await CancelRoute.POST(
      request('POST', '/api/engines/packs/onnxruntime-cuda/cancel'),
      context('onnxruntime-cuda'),
    )

    const remove = await PackRoute.DELETE(
      request('DELETE', '/api/engines/packs/onnxruntime-cuda'),
      context('onnxruntime-cuda'),
    )

    expect(cancel.status).toBe(204)
    expect(remove.status).toBe(204)
  })
})
